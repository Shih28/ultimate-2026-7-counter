// The browsers inside Instagram, LINE and friends often have no camera and cannot save a video. Offer the way out before anything starts.
import { t } from './i18n.js';
import { $ } from './state.js';
const ua = navigator.userAgent;
export const inApp =
  /Instagram|Barcelona|FBAN|FBAV|FB_IAB|\bLine\/|MicroMessenger|Threads|TikTok|musical_ly|BytedanceWebview|Snapchat|KAKAOTALK|Twitter|LinkedInApp|Pinterest|; wv\)/i.test(
    ua,
  );
const android = /Android/i.test(ua);

/** The address that asks this app to hand the page to the real browser. Apps may ignore it, so the words beside it say how to do it by hand. */
export function wayOut(href = location.href) {
  const u = new URL(href);
  if (/\bLine\//i.test(ua)) {
    u.searchParams.set('openExternalBrowser', '1'); // LINE's own switch
    return u.href;
  }
  const rest = `${u.host}${u.pathname}${u.search}`;
  return android ? `intent://${rest}#Intent;scheme=https;action=android.intent.action.VIEW;end` : `x-safari-https://${rest}`;
}
export function outsideWords() {
  $('out').hidden = !inApp;
  if (!inApp) return;
  $('outGo').textContent = t(android ? 'outChrome' : 'outSafari');
  $('outGo').href = wayOut();
  $('enter').textContent = t('outStay');
  $('enter').className = 'link';
}
/** Copies the address, for whoever has to paste it into another browser. */
export async function copyAddress(button) {
  try {
    await navigator.clipboard.writeText(location.href);
    button.textContent = t('copied');
  } catch {
    prompt(t('copy'), location.href); // no clipboard here
  }
}
