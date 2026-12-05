/**
 * يلتقط حدث `beforeinstallprompt` قبل تحميل React.
 *
 * Chrome/Edge يطلقان الحدث مبكرًا — غالبًا قبل أن يركّب زر التثبيت مستمعه
 * في useEffect — فيضيع الحدث ويبقى الزر مخفيًا رغم أن التطبيق قابل
 * للتثبيت. السكربت يحفظه في `window.__installPrompt` ويعلن حدثًا خاصًا
 * يلتقطه الزر متى ركّب.
 */
const SCRIPT = `(function(){try{
window.addEventListener('beforeinstallprompt',function(e){
e.preventDefault();window.__installPrompt=e;
window.dispatchEvent(new Event('installpromptready'));});
window.addEventListener('appinstalled',function(){window.__installPrompt=null;});
}catch(e){}})();`;

export function InstallPromptScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
