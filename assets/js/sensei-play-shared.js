function el(tag, value = '', attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = value;
  for (const [key, text] of Object.entries(attributes)) node.setAttribute(key, text);
  return node;
}

function group(className, ...children) {
  const node = el('div', '', { class: className });
  node.append(...children);
  return node;
}

function button(label, action, primary = false) {
  const node = el('button', label, { class: 'quiz-button' + (primary ? ' primary' : ''), type: 'button' });
  node.addEventListener('click', action);
  return node;
}

function field(label, control) {
  const wrapper = el('label', label, { class: 'quiz-field' });
  wrapper.append(control);
  return wrapper;
}

// Furigana markup: 漢字{かんじ} (site convention) or <ruby>漢字<rt>かんじ</rt></ruby>.
// Only ruby and its annotation are interpreted; every other authored string
// becomes a text node, so quiz content can never inject HTML. The brace base
// is kanji-only, so 遊{あそ}び annotates 遊 alone, never preceding kana.
function rich(text) {
  const node = el('span');
  let offset = 0;
  for (const match of String(text).matchAll(/<ruby>([^<>]+)<rt>([^<>]+)<\/rt><\/ruby>|([㐀-鿿豈-﫿々]+)\{([^{}]+)\}/gu)) {
    node.append(document.createTextNode(text.slice(offset, match.index)));
    const ruby = el('ruby', match[1] || match[3]);
    ruby.append(el('rt', match[2] || match[4]));
    node.append(ruby);
    offset = match.index + match[0].length;
  }
  node.append(document.createTextNode(text.slice(offset)));
  return node;
}

function prompt(text, tag = 'h2') {
  const node = el(tag, '', { class: 'play-prompt' });
  node.append(rich(text));
  return node;
}

function richButton(label, action, primary = false) {
  const node = button('', action, primary);
  node.append(rich(label));
  return node;
}

function panel(title, ...children) {
  return group('quiz-card play-screen', el('h2', title), ...children);
}

async function api(values, authorization) {
  const response = await fetch('/api/sensei', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
    body: JSON.stringify(values)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function readToken(key) {
  try {
    const token = localStorage.getItem(key);
    if (token) return token;
    const value = crypto.randomUUID();
    localStorage.setItem(key, value);
    return value;
  } catch {
    return crypto.randomUUID();
  }
}

function displayOption(option, quiz) {
  return option.position === 0 ? quiz('true') : option.position === 1 ? quiz('false') : option.text;
}


// Projector answer tiles: same shape+colour order on the big screen and on
// student phones, so a tile position means the same option on both.
const tileShapes = ['▲', '◆', '●', '■', '★', '⬢'];

export { el, group, button, richButton, rich, field, prompt, panel, api, readToken, displayOption, tileShapes };
