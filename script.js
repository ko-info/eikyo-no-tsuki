
/* =================================
   基本設定
================================= */

// Googleスプレッドシートの公開CSV
const SHEET_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ9_3QR3hXOiP6Wxq4wQMy5_oPTjhfSDhfL2SyXuCKaR3KWwLnaywZkPhMnFCtZTe-rbF1d2koaihia/pub?gid=0&single=true&output=csv";

// Supabase
const SUPABASE_URL =
  "https://xyubqxleizbgwtqshlsa.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_ojQd-GY6sStUtsaY7Dr4BQ_O0lZ0JJG";

let supabaseClient = null;

if (window.supabase?.createClient) {
  supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
  );
}

/* =================================
   CSV読み込み
================================= */

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      if (quoted && next === '"') {
        cell += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if (
      (char === "\n" || char === "\r") &&
      !quoted
    ) {
      if (char === "\r" && next === "\n") {
        i++;
      }

      row.push(cell);
      rows.push(row);

      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function normalizeId(value) {
  const text = String(value ?? "").trim();

  if (/^\d+$/.test(text)) {
    return String(Number(text));
  }

  return text;
}

function formatDate(value) {
  const text = String(value ?? "").trim();

  const match = text.match(
    /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/
  );

  if (match) {
    return `${match[1]}/${Number(match[2])}/${Number(match[3])}公開`;
  }

  return text ? `${text}公開` : "";
}

function dateSortValue(value) {
  const text = String(value ?? "").trim();

  const match = text.match(
    /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/
  );

  if (!match) {
    return 0;
  }

  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  ).getTime();
}

async function getEpisodes() {
  const response = await fetch(SHEET_CSV_URL, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("スプレッドシートを読み込めませんでした。");
  }

  const csv = await response.text();
  const rows = parseCSV(csv);

  if (rows.length < 2) {
    return [];
  }

  return rows
    .slice(1)
    .filter(row => row.some(cell => cell !== ""))
    .map((row, index) => ({
      id: String(row[0] || index + 1).trim(),
      number: String(row[1] || "").trim(),
      title: String(row[2] || "").trim(),
      caption: String(row[3] || "").trim(),
      date: String(row[4] || "").trim(),
      status: String(row[5] || "").trim(),
      body: String(row[6] ?? "")
    }))
    .filter(episode => episode.status === "公開");
}

/* =================================
   共通エラー表示
================================= */

function showError(message) {
  const errorElement = document.getElementById("page-error");

  if (!errorElement) return;

  errorElement.hidden = false;
  errorElement.textContent = message;
}

/* =================================
   HOME：エピソード一覧
================================= */

const episodesElement = document.getElementById("episodes");
const sortOrder = document.getElementById("sort-order");

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

function renderEpisodeList(episodes) {
  if (!episodesElement) return;

  episodesElement.replaceChildren();

  const sorted = [...episodes].sort((a, b) => {
    const difference =
      dateSortValue(a.date) - dateSortValue(b.date);

    if (difference === 0) {
      return 0;
    }

    return sortOrder.value === "old"
      ? difference
      : -difference;
  });

  if (sorted.length === 0) {
    episodesElement.appendChild(
      createElement(
        "p",
        "empty-message",
        "現在公開されているエピソードはありません。"
      )
    );

    return;
  }

  sorted.forEach(episode => {
    const link = document.createElement("a");

    link.className = "episode-card";
    link.href =
      `novel.html?id=${encodeURIComponent(episode.id)}`;

    const number = createElement(
      "p",
      "episode-card-number",
      episode.number
    );

    const title = createElement(
      "h2",
      "episode-card-title",
      episode.title
    );

    const caption = createElement(
      "p",
      "episode-card-caption",
      episode.caption
    );

    const date = createElement(
      "p",
      "episode-card-date",
      formatDate(episode.date)
    );

    link.append(number, title, caption, date);
    episodesElement.appendChild(link);
  });
}

async function startHome() {
  try {
    const episodes = await getEpisodes();

    renderEpisodeList(episodes);

    sortOrder?.addEventListener("change", () => {
      renderEpisodeList(episodes);
    });

  } catch (error) {
    console.error(error);

    if (episodesElement) {
      episodesElement.replaceChildren();

      episodesElement.appendChild(
        createElement(
          "p",
          "empty-message",
          "エピソードを読み込めませんでした。通信状況やスプレッドシートの公開設定を確認してください。"
        )
      );
    }
  }
}

/* =================================
   NOVEL：本文表示
================================= */

const reader = document.getElementById("reader");
const readingArea = document.getElementById("reading-area");
const episodeBody = document.getElementById("episode-body");

let currentEpisode = null;

async function startNovel() {
  try {
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("id");

    if (requestedId === null || requestedId === "") {
      showError("エピソードが指定されていません。一覧から読みたい話を選んでください。");
      return;
    }

    const episodes = await getEpisodes();

    currentEpisode = episodes.find(
      episode =>
        normalizeId(episode.id) === normalizeId(requestedId)
    );

    if (!currentEpisode) {
      showError("指定されたエピソードが見つかりません。IDや公開状態を確認してください。");
      return;
    }

    displayEpisode(currentEpisode);

  } catch (error) {
    console.error(error);
    showError("エピソードを読み込めませんでした。通信状況やスプレッドシートの公開設定を確認してください。");
  }
}

function displayEpisode(episode) {
  reader.hidden = false;

  document.getElementById("episode-number").textContent =
    episode.number;

  document.getElementById("episode-title").textContent =
    episode.title;

  document.getElementById("episode-caption").textContent =
    episode.caption;

  document.getElementById("episode-date").textContent =
    formatDate(episode.date);

  // 本文はHTMLとして処理せず、そのまま表示する
  episodeBody.textContent = episode.body;

  document.title =
    `${episode.title}｜盈虚の月は誰がために`;

  initializeSettings();
  restoreReadingPosition();
  loadComments();
}

/* =================================
   読書設定
================================= */

const fontChoice = document.getElementById("font-choice");
const sizeChoice = document.getElementById("size-choice");
const colorChoice = document.getElementById("color-choice");
const writingChoice = document.getElementById("writing-choice");

const SETTINGS_KEY = "eikyo-reading-settings";

function loadSettings() {
  try {
    return JSON.parse(
      localStorage.getItem(SETTINGS_KEY)
    ) || {};
  } catch {
    return {};
  }
}

function applySettings() {
  // 書体
  episodeBody.classList.toggle(
    "font-gothic",
    fontChoice.value === "gothic"
  );

  // 文字サイズ
  episodeBody.classList.remove(
    "size-small",
    "size-medium",
    "size-large"
  );

  episodeBody.classList.add(
    `size-${sizeChoice.value}`
  );

  // 配色
  readingArea.classList.remove(
    "color-paper",
    "color-blue",
    "color-dark",
    "color-night"
  );

  readingArea.classList.add(
    `color-${colorChoice.value}`
  );

  // 横書き・縦書き
  episodeBody.classList.remove(
    "writing-horizontal",
    "writing-vertical"
  );

  episodeBody.classList.add(
    `writing-${writingChoice.value}`
  );

  // 設定を保存
  const settings = {
    font: fontChoice.value,
    size: sizeChoice.value,
    color: colorChoice.value,
    writing: writingChoice.value
  };

  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify(settings)
  );
}

function initializeSettings() {
  const settings = loadSettings();

  // 保存済み設定がある場合は復元
  if (settings.font) {
    fontChoice.value = settings.font;
  }

  if (settings.size) {
    sizeChoice.value = settings.size;
  }

  if (settings.color) {
    colorChoice.value = settings.color;
  }

  if (settings.writing) {
    writingChoice.value = settings.writing;
  }

  // 初期値はHTML側で横書き・白地黒文字に設定済み
  [
    fontChoice,
    sizeChoice,
    colorChoice,
    writingChoice
  ].forEach(control => {
    control.addEventListener("change", applySettings);
  });

  applySettings();
}

/* =================================
   読書位置の自動保存・復元
================================= */

let savePositionTimer = null;

function positionKey() {
  return `eikyo-reading-position-${currentEpisode.id}`;
}

function saveReadingPosition() {
  if (!currentEpisode || !readingArea) return;

  const position = {
    top: readingArea.scrollTop,
    left: readingArea.scrollLeft
  };

  localStorage.setItem(
    positionKey(),
    JSON.stringify(position)
  );
}

function restoreReadingPosition() {
  if (!currentEpisode || !readingArea) return;

  const saved = localStorage.getItem(positionKey());

  if (!saved) return;

  try {
    const position = JSON.parse(saved);

    requestAnimationFrame(() => {
      readingArea.scrollTop =
        Number(position.top) || 0;

      readingArea.scrollLeft =
        Number(position.left) || 0;

      const notice =
        document.getElementById("restore-notice");

      notice.hidden = false;

      setTimeout(() => {
        notice.hidden = true;
      }, 3000);
    });

  } catch {
    localStorage.removeItem(positionKey());
  }
}

if (readingArea) {
  readingArea.addEventListener("scroll", () => {
    clearTimeout(savePositionTimer);

    savePositionTimer = setTimeout(
      saveReadingPosition,
      250
    );
  });
}

window.addEventListener(
  "pagehide",
  saveReadingPosition
);

/* =================================
   コメント・返信
================================= */

const commentForm = document.getElementById("comment-form");
const commentList = document.getElementById("comment-list");
const commentStatus = document.getElementById("comment-status");

async function loadComments() {
  if (!commentList || !currentEpisode) return;

  commentList.replaceChildren();

  if (!supabaseClient) {
    commentList.appendChild(
      createElement(
        "p",
        "empty-message",
        "コメント機能に接続できません。設定を確認してください。"
      )
    );

    return;
  }

  const { data, error } = await supabaseClient
    .from("comments")
    .select("*")
    .eq("episode_id", currentEpisode.id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("コメント取得エラー:", error);

    commentList.appendChild(
      createElement(
        "p",
        "empty-message",
        "コメントを読み込めませんでした。時間をおいて再度お試しください。"
      )
    );

    return;
  }

  if (!data || data.length === 0) {
    commentList.appendChild(
      createElement(
        "p",
        "empty-message",
        "まだコメントはありません。"
      )
    );

    return;
  }

  const roots = data.filter(
    comment => !comment.parent_id
  );

  const replies = data.filter(
    comment => comment.parent_id
  );

  roots.forEach(comment => {
    const children = replies.filter(
      reply =>
        String(reply.parent_id) === String(comment.id)
    );

    commentList.appendChild(
      renderComment(comment, children)
    );
  });
}

function renderComment(comment, replies = []) {
  const item = createElement("div", "comment-item");

  const name = createElement(
    "p",
    "comment-name",
    `${comment.nickname}さん`
  );

  const body = createElement(
    "p",
    "comment-text",
    comment.body
  );

  const date = new Date(comment.created_at);

  const meta = createElement(
    "p",
    "comment-meta",
    Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleString("ja-JP")
  );

  item.append(name, body, meta);

  // 返信ボタンは親コメントにのみ表示
  if (!comment.parent_id) {
    const replyButton = createElement(
      "button",
      "reply-button",
      "返信"
    );

    replyButton.type = "button";

    replyButton.addEventListener("click", () => {
      if (item.querySelector(".reply-form")) {
        return;
      }

      item.appendChild(
        makeReplyForm(comment.id)
      );

      replyButton.disabled = true;
    });

    item.appendChild(replyButton);
  }

  // 返信一覧
  if (replies.length > 0) {
    const replyList = createElement(
      "div",
      "reply-list"
    );

    replies.forEach(reply => {
      replyList.appendChild(
        renderComment(reply)
      );
    });

    item.appendChild(replyList);
  }

  return item;
}

function makeReplyForm(parentId) {
  const form = createElement("form", "reply-form");

  const nameLabel = createElement(
    "label",
    "",
    "ニックネーム"
  );

  const nameInput = document.createElement("input");
  nameInput.maxLength = 20;
  nameInput.required = true;
  nameInput.placeholder = "ニックネーム";

  const bodyLabel = createElement(
    "label",
    "",
    "返信"
  );

  const bodyInput = document.createElement("textarea");
  bodyInput.maxLength = 2000;
  bodyInput.required = true;
  bodyInput.placeholder = "返信を記入";

  const submit = createElement(
    "button",
    "submit-button",
    "返信を送信"
  );

  submit.type = "submit";

  const status = createElement(
    "p",
    "form-status"
  );

  form.append(
    nameLabel,
    nameInput,
    bodyLabel,
    bodyInput,
    submit,
    status
  );

  form.addEventListener("submit", async event => {
    event.preventDefault();

    await sendComment({
      nickname: nameInput.value,
      body: bodyInput.value,
      parentId,
      button: submit,
      status
    });

    if (status.dataset.success === "true") {
      form.remove();
    }
  });

  return form;
}

async function sendComment({
  nickname,
  body,
  parentId = null,
  button,
  status
}) {
  const cleanNickname = nickname.trim();
  const cleanBody = body.trim();

  if (!cleanNickname || !cleanBody) {
    status.textContent =
      "ニックネームとコメントを入力してください。";

    return;
  }

  if (
    cleanNickname.length > 20 ||
    cleanBody.length > 2000
  ) {
    status.textContent =
      "文字数の上限を超えています。";

    return;
  }

  if (!supabaseClient) {
    status.textContent =
      "コメント機能に接続できません。";

    return;
  }

  button.disabled = true;
  status.textContent = "送信しています…";
  status.dataset.success = "false";

  const { error } = await supabaseClient
    .from("comments")
    .insert({
      episode_id: currentEpisode.id,
      nickname: cleanNickname,
      body: cleanBody,
      parent_id: parentId
    });

  button.disabled = false;

  if (error) {
    console.error("コメント送信エラー:", error);

    status.textContent =
      "送信できませんでした。時間をおいて再度お試しください。";

    return;
  }

  status.textContent = "投稿しました！";
  status.dataset.success = "true";

  if (!parentId && commentForm) {
    commentForm.reset();
  }

  await loadComments();
}

if (commentForm) {
  commentForm.addEventListener("submit", async event => {
    event.preventDefault();

    const button = commentForm.querySelector(
      "button[type='submit']"
    );

    await sendComment({
      nickname:
        document.getElementById("nickname").value,

      body:
        document.getElementById("comment-body").value,

      button,
      status: commentStatus
    });
  });
}

/* =================================
   ページ判定・起動
================================= */

if (episodesElement) {
  // index.html：一覧だけを表示
  startHome();
}

if (reader) {
  // novel.html：指定された本文だけを表示
  startNovel();
}
