const language = document.querySelector('.language');
const menu = document.querySelector('.menu');
const nav = document.querySelector('nav');
const notice = document.querySelector('.notice');
const steps = document.querySelector('.steps');
const tabs = [...steps.querySelectorAll('button')];
const url = new URL(location.href);

// Keep the English page readable without JavaScript.
for (const command of document.querySelectorAll('.command')) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.setAttribute('aria-label', 'Copy command');
  button.dataset.zhLabel = '复制命令';
  button.innerHTML = '<svg aria-hidden="true"><use href="#copy"/></svg>';
  command.append(button);
  button.addEventListener('click', () => copyCommand(command.querySelector('code'), button));
}

let noticeTimer;
async function copyCommand(code, button) {
  const chinese = document.documentElement.lang === 'zh-CN';
  let copied = false;
  try {
    await navigator.clipboard.writeText(code.textContent);
    copied = true;
  } catch {
    // On restricted origins leave the command selected for manual copying.
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    if (copied) selection.removeAllRanges();
  }
  if (copied) {
    notice.textContent = chinese ? '命令已复制' : 'Command copied';
    button.classList.add('copied');
    button.querySelector('use').setAttribute('href', '#check');
    setTimeout(() => {
      button.classList.remove('copied');
      button.querySelector('use').setAttribute('href', '#copy');
    }, 1700);
  } else {
    notice.textContent = chinese ? '已选中命令，请手动复制。' : 'Command selected. Copy it manually.';
  }
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 2300);
}

// An explicit language choice travels with shared links. Plain URLs always open in English.
const translations = [...document.querySelectorAll('[data-zh], [data-zh-label]')].map(element => ({
  element,
  english: element.dataset.zh ? element.textContent : element.getAttribute('aria-label'),
}));
const meta = document.querySelector('meta[name="description"]');
const description = meta.content;

function setLanguage(chinese) {
  document.documentElement.lang = chinese ? 'zh-CN' : 'en';
  for (const { element, english } of translations) {
    if (element.dataset.zh) element.textContent = chinese ? element.dataset.zh : english;
    else element.setAttribute('aria-label', chinese ? element.dataset.zhLabel : english);
  }
  meta.content = chinese ? document.querySelector('.hero p').textContent : description;
  for (const link of document.querySelectorAll('.docs')) {
    link.href = link.href.replace(/USAGE(?:\.zh-CN)?\.md$/, chinese ? 'USAGE.zh-CN.md' : 'USAGE.md');
  }
  for (const option of language.querySelectorAll('button')) {
    option.setAttribute('aria-pressed', option.lang === document.documentElement.lang);
  }
}

setLanguage(url.searchParams.get('lang') === 'zh');
language.hidden = false;
for (const choice of language.querySelectorAll('button')) {
  choice.addEventListener('click', () => {
    const chinese = choice.lang === 'zh-CN';
    setLanguage(chinese);
    language.open = false;
    language.querySelector('summary').focus();
    if (chinese) url.searchParams.set('lang', 'zh');
    else url.searchParams.delete('lang');
    url.hash = location.hash;
    if (location.protocol !== 'file:') history.replaceState(null, '', url);
  });
}

menu.hidden = false;
menu.addEventListener('click', () => {
  const opening = menu.getAttribute('aria-expanded') === 'false';
  menu.setAttribute('aria-expanded', opening);
  if (opening) nav.querySelector('a').focus();
});
document.addEventListener('click', event => {
  if (!language.contains(event.target)) language.open = false;
  if (!menu.contains(event.target)) menu.setAttribute('aria-expanded', 'false');
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (language.open) {
    language.open = false;
    language.querySelector('summary').focus();
  } else if (menu.getAttribute('aria-expanded') === 'true') {
    menu.setAttribute('aria-expanded', 'false');
    menu.focus();
  }
});

// Enhance the four standalone examples as a keyboard-navigable tab set.
function showStep(selected) {
  for (const tab of tabs) {
    const active = selected === tab;
    tab.tabIndex = active ? 0 : -1;
    tab.setAttribute('aria-selected', active);
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  }
}
steps.setAttribute('role', 'tablist');
steps.hidden = false;
const narrow = matchMedia('(max-width: 820px)');
function orientSteps() {
  steps.setAttribute('aria-orientation', narrow.matches ? 'horizontal' : 'vertical');
}
orientSteps();
narrow.addEventListener('change', orientSteps);
for (const tab of tabs) {
  const panel = document.getElementById(tab.getAttribute('aria-controls'));
  tab.id = panel.id + '-tab';
  tab.setAttribute('role', 'tab');
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', tab.id);
  panel.tabIndex = 0;
  tab.addEventListener('click', () => showStep(tab));
}
showStep(tabs[0]);
steps.addEventListener('keydown', event => {
  const current = tabs.indexOf(event.target);
  const [prev, next] = narrow.matches ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const positions = { [prev]: current - 1, [next]: current + 1, Home: 0, End: tabs.length - 1 };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  const tab = tabs[(positions[event.key] + tabs.length) % tabs.length];
  showStep(tab);
  tab.focus();
});
