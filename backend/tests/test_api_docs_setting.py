"""L1-014: مخطط OpenAPI وSwagger مغلقان حين API_DOCS_PUBLIC=False (الإنتاج)."""

import importlib

import pytest
from django.urls import clear_url_caches

import config.urls


@pytest.fixture
def reload_urls(settings):
    def _reload(public):
        settings.API_DOCS_PUBLIC = public
        clear_url_caches()
        importlib.reload(config.urls)

    yield _reload
    settings.API_DOCS_PUBLIC = True
    clear_url_caches()
    importlib.reload(config.urls)


@pytest.mark.django_db
def test_docs_hidden_when_not_public(client, reload_urls):
    reload_urls(False)
    assert client.get("/api/schema/").status_code == 404
    assert client.get("/api/schema/swagger-ui/").status_code == 404
    assert client.get("/api/v1/health/").status_code == 200


@pytest.mark.django_db
def test_docs_served_when_public(client, reload_urls):
    reload_urls(True)
    assert client.get("/api/schema/swagger-ui/").status_code == 200


def test_prod_settings_close_docs_by_default():
    source = open(config.urls.settings.BASE_DIR / "config/settings/prod.py", encoding="utf-8").read()
    assert 'env.bool("API_DOCS_PUBLIC", default=False)' in source
