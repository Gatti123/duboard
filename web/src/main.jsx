import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
// swiping down inside the app scrolls the feed / sheets instead of closing or minimising it
try { if (tg?.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes(); } catch { /* ignore */ }

// on-screen keyboard: hide the tab bar while typing, keep the field visible, size sheets to the visible area
const root = document.documentElement;
const TEXTY = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(el.type)));
let kbTimer;
document.addEventListener('focusin', (e) => {
  if (!TEXTY(e.target)) return;
  clearTimeout(kbTimer);
  root.classList.add('kb');
  const el = e.target;
  setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* ignore */ } }, 320);
});
document.addEventListener('focusout', () => {
  clearTimeout(kbTimer);
  kbTimer = setTimeout(() => { if (!TEXTY(document.activeElement)) root.classList.remove('kb'); }, 120);
});
const vv = window.visualViewport;
if (vv) {
  const sync = () => root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
  vv.addEventListener('resize', sync);
  sync();
}

createRoot(document.getElementById('root')).render(<App />);
