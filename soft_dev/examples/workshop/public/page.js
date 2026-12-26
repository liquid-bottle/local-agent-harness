const button = document.querySelector('button');
const notice = document.querySelector('#status');
let nextAction = null;

function show(message, label, action = null) {
  nextAction = action;
  notice.textContent = message;
  button.textContent = label;
  // Keep keyboard focus while the label and availability change.
  button.setAttribute('aria-disabled', String(!action));
}

async function update(method) {
  const writing = method === 'PUT';
  if (writing) show('正在确认你的名额…', '提交中…');
  else show('正在查询名额…', '查询中…');

  try {
    const response = await fetch('/api/registration', {
      method, signal: AbortSignal.timeout(8000),
    });
    const result = await response.json();
    if (response.status === 409 && result.type === 'urn:example:workshop-full') {
      return show('最后一个名额刚被领走了。', '名额已满');
    }
    if (!response.ok) throw new Error('无法确认报名状态');
    if (result.registered === true && result.remaining === 0) {
      return show('报名成功，已为你保留名额。', '已报名');
    }
    if (writing || result.registered !== false) throw new Error('报名状态不明确');
    if (result.remaining === 0) return show('本场已满，暂时无法报名。', '名额已满');
    if (result.remaining === 1) return show('仅剩 1 个名额', '报名参加', 'PUT');
    throw new Error('名额数据不完整');
  } catch {
    const message = writing ? '提交结果待确认，请重新查询。' : '暂时无法获取名额，请重试。';
    show(message, '重新查询', 'GET');
  }
}

button.addEventListener('click', () => {
  if (nextAction) update(nextAction);
});
update('GET');
