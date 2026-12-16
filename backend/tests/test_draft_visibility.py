"""L1-001: المسودات لا تظهر للزوار في أي مسار قراءة، لا في list/retrieve وحدهما."""

import pytest
from django.core.management import call_command

from apps.blog.models import Post, SavedPost
from apps.portfolio.models import Project

pytestmark = pytest.mark.django_db

POSTS_URL = "/api/v1/posts/"


@pytest.fixture
def blog(db):
    call_command("seed_groups", verbosity=0)
    call_command("seed_blog", verbosity=0)


@pytest.fixture
def content(db):
    call_command("seed_groups", verbosity=0)
    call_command("seed_content", verbosity=0)


def _login(client, user):
    response = client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": user.raw_password},
        format="json",
    )
    assert response.status_code == 200, response.data
    return client


def _make_draft():
    post = Post.objects.order_by("-view_count").first()
    post.status = Post.Status.DRAFT
    post.save()
    return post


@pytest.mark.parametrize("path", ["latest/", "popular/"])
def test_custom_post_lists_hide_drafts_from_visitors(api_client, blog, path):
    draft = _make_draft()
    slugs = [p["slug"] for p in api_client.get(f"{POSTS_URL}{path}").data]
    assert draft.slug not in slugs
    assert slugs  # المنشور يبقى ظاهرًا


@pytest.mark.parametrize("path", ["latest/", "popular/"])
def test_staff_with_change_permission_still_see_drafts(api_client, blog, make_user, path):
    draft = _make_draft()
    _login(api_client, make_user(email="cm@example.com", role="content_manager"))
    slugs = [p["slug"] for p in api_client.get(f"{POSTS_URL}{path}").data]
    assert draft.slug in slugs


def test_member_cannot_save_a_draft(logged_in_client, blog):
    draft = _make_draft()
    response = logged_in_client.post(f"{POSTS_URL}{draft.slug}/save/")
    assert response.status_code == 404
    assert not SavedPost.objects.filter(post=draft).exists()


def test_saved_list_hides_a_post_unpublished_after_saving(logged_in_client, member, blog):
    post = Post.objects.first()
    assert logged_in_client.post(f"{POSTS_URL}{post.slug}/save/").data == {"saved": True}
    post.status = Post.Status.DRAFT
    post.save()
    response = logged_in_client.get(f"{POSTS_URL}saved/")
    assert response.status_code == 200
    assert response.data["count"] == 0


def test_member_can_still_save_and_unsave_published_posts(logged_in_client, blog):
    post = Post.objects.filter(status=Post.Status.PUBLISHED).first()
    assert logged_in_client.post(f"{POSTS_URL}{post.slug}/save/").data == {"saved": True}
    assert logged_in_client.get(f"{POSTS_URL}saved/").data["count"] == 1
    assert logged_in_client.post(f"{POSTS_URL}{post.slug}/save/").data == {"saved": False}


def test_featured_projects_hide_unpublished(api_client, content):
    project = Project.objects.first()
    project.is_featured = True
    project.is_published = False
    project.save()
    slugs = [p["slug"] for p in api_client.get("/api/v1/projects/featured/").data]
    assert project.slug not in slugs
