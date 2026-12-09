
/* =====================================
   盈虚の月は誰がために
   Googleスプレッドシート連携
===================================== */

const SHEET_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ9_3QR3hXOiP6Wxq4wQMy5_oPTjhfSDhfL2SyXuCKaR3KWwLnaywZkPhMnFCtZTe-rbF1d2koaihia/pub?gid=0&single=true&output=csv";

const SETTINGS_KEY = "eikyo-settings";

/* =====================================
   CSV解析
   セル内の改行・カンマにも対応
===================================== */

function parseCSV(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") {
        i++;
      }

      row.push(value);

      if (row.some(cell => cell.trim() !== "")) {
        rows.push(row);
      }

      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  row.push(value);

  if (row.some(cell => cell.trim() !== "")) {
    rows.push(row);
  }

  return rows;
}

/* =====================================
   スプレッドシート取得
===================================== */

async function getEpisodes() {
  const response = await fetch(SHEET_URL, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("スプレッドシートを取得できません。");
  }

  const csv = await response.text();
  const rows = parseCSV(csv.replace(/^\uFEFF/, ""));

  if (rows.length < 2) return [];

  const headers = rows[0].map(value => value.trim());

  const required = [
    "ID",
    "エピソード番号",
    "タイトル",
    "キャプション",
    "公開日",
    "公開/非公開",
    "本文"
  ];

  for (const name of required) {
    if (!headers.includes(name)) {
      throw new Error("スプレッドシートの列名を確認してください：" + name);
    }
  }

  const index = {};

  required.forEach(name => {
    index[name] = headers.indexOf(name);
  });

  return rows.slice(1)
    .filter(row => row.length > 1)
    .map(row => {
      const id = (row[index["ID"]] || "").trim();
      const number = (row[index["エピソード番号"]] || "").trim();

      return {
        id: id || number,
        number,
        title: (row[index["タイトル"]] || "").trim(),
        caption: (row[index["キャプション"]] || "").trim(),
        date: (row[index["公開日"]] || "").trim(),
        status: (row[index["公開/非公開"]] || "").trim(),

        // 本文は加工せず、そのまま保持
        body: row[index["本文"]] || ""
      };
    })
    .filter(episode =>
      episode.status === "公開" &&
      episode.id !== ""
    )
    .sort((a, b) =>
      a.date.localeCompare(b.date, "ja")
    );
}

/* =====================================
   エピソードカード
===================================== */

function createEpisodeCard(episode) {
  const link = document.createElement("a");

  link.className = "episode-card";
  link.href =
    "novel.html?id=" + encodeURIComponent(episode.id);

  const meta = document.createElement("div");
  meta.className = "episode-meta";
  meta.textContent =
    episode.number + " ・ " + episode.date;

  const title = document.createElement("h3");
  title.textContent = episode.title;

  const caption = document.createElement("p");
  caption.textContent = episode.caption;

  link.append(meta, title, caption);

  return link;
}

/* =====================================
   HOME
===================================== */

function renderHome(episodes) {
  const container = document.getElementById("latest-episode");

  if (!container) return;

  container.replaceChildren();

  const latest = [...episodes].reverse().slice(0, 3);

  if (latest.length === 0) {
    container.textContent = "公開中の作品はありません。";
    return;
  }

  latest.forEach(episode => {
    container.appendChild(createEpisodeCard(episode));
  });
}

/* =====================================
   物語一覧
===================================== */

function renderNovelList(episodes) {
  const container = document.getElementById("episode-list");

  if (!container) return;

  container.replaceChildren();

  if (episodes.length === 0) {
    container.textContent = "公開中の作品はありません。";
    return;
  }

  [...episodes].reverse().forEach(episode => {
    container.appendChild(createEpisodeCard(episode));
  });
}

/* =====================================
   読書設定
===================================== */

function getSettings() {
  const defaults = {
    font: "mincho",
    color: "white-black",
    direction: "vertical",
    size: "medium"
  };

  try {
    return {
      ...defaults,
      ...JSON.parse(
        localStorage.getItem(SETTINGS_KEY) || "{}"
      )
    };
  } catch {
    return defaults;
  }
}

function applySettings() {
  const settings = getSettings();
  const article = document.getElementById("reader-text");

  if (!article) return;

  article.className =
    "reader-text" +
    " font-" + settings.font +
    " color-" + settings.color +
    " direction-" + settings.direction +
    " size-" + settings.size;

  document.getElementById("font-setting").value =
    settings.font;

  document.getElementById("color-setting").value =
    settings.color;

  document.getElementById("direction-setting").value =
    settings.direction;

  document.getElementById("size-setting").value =
    settings.size;
}

function setupSettings() {
  const mapping = {
    "font-setting": "font",
    "color-setting": "color",
    "direction-setting": "direction",
    "size-setting": "size"
  };

  Object.entries(mapping).forEach(([elementId, key]) => {
    const element = document.getElementById(elementId);

    element.addEventListener("change", () => {
      const settings = getSettings();
      settings[key] = element.value;

      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify(settings)
      );

      applySettings();
    });
  });

  applySettings();
}

/* =====================================
   しおり・読書位置
===================================== */

function bookmarkKey(id) {
  return "eikyo-bookmark-" + id;
}

function savePosition(id, article) {
  const position = {
    top: article.scrollTop,
    left: article.scrollLeft
  };

  localStorage.setItem(
    bookmarkKey(id),
    JSON.stringify(position)
  );
}

function setupBookmarks(id) {
  const article = document.getElementById("reader-text");
  const message = document.getElementById("bookmark-message");
  const manual = document.getElementById("manual-bookmark");
  const goTop = document.getElementById("go-top");

  let timer;

  const saved = localStorage.getItem(bookmarkKey(id));

  // スクロール位置を自動保存
  article.addEventListener("scroll", () => {
    clearTimeout(timer);

    timer = setTimeout(() => {
      savePosition(id, article);
    }, 500);
  });

  // 手動しおり
  manual.addEventListener("click", () => {
    savePosition(id, article);
    message.textContent = "この位置にしおりを保存しました。";
  });

  // 前回の位置に復元
  if (saved) {
    try {
      const position = JSON.parse(saved);

      requestAnimationFrame(() => {
        article.scrollTop = position.top || 0;
        article.scrollLeft = position.left || 0;

        message.textContent =
          "前回読んだ位置に移動しました。";

        goTop.hidden = false;
      });
    } catch {
      localStorage.removeItem(bookmarkKey(id));
    }
  }

  // 先頭へ
  goTop.addEventListener("click", () => {
    article.scrollTo({
      top: 0,
      left: 0,
      behavior: "smooth"
    });

    message.textContent = "先頭に移動しました。";
    goTop.hidden = true;

    savePosition(id, article);
  });
}

/* =====================================
   掲示板
===================================== */

function setupComments() {
  const area = document.getElementById("comments-area");
  const notice = document.getElementById("comments-notice");

  if (!area) return;

  area.hidden = false;

  const isLocal =
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1" ||
    location.protocol === "file:";

  if (isLocal) {
    notice.textContent =
      "掲示板はサイト公開後、サービスの設定を完了すると表示されます。";
    return;
  }

  notice.textContent =
    "掲示板を読み込んでいます……";

  if (!document.querySelector("[data-disfora-script]")) {
    const script = document.createElement("script");

    script.src = "https://disfora.com/public/disfora.js";
    script.async = true;
    script.setAttribute("data-disfora-script", "true");

    document.body.appendChild(script);
  }
}

/* =====================================
   本文表示
===================================== */

function renderReader(episodes, id) {
  const episode = episodes.find(item => item.id === id);

  const listSection =
    document.getElementById("episode-list-section");

  const reader =
    document.getElementById("reader");

  if (!episode) {
    const list = document.getElementById("episode-list");
    list.textContent = "作品が見つかりません。";
    return;
  }

  listSection.hidden = true;
  reader.hidden = false;

  document.getElementById("reader-chapter").textContent =
    episode.number;

  document.getElementById("reader-title").textContent =
    episode.title;

  document.getElementById("reader-subtitle").textContent =
    episode.caption;

  document.getElementById("reader-date").textContent =
    episode.date;

  // 本文は一つのセルの内容をそのまま表示
  const article = document.getElementById("reader-text");
  article.textContent = episode.body;

  setupSettings();
  setupBookmarks(episode.id);
  setupComments();

  // 前後のエピソード
  const index = episodes.findIndex(item => item.id === id);

  const previous =
    document.getElementById("previous-episode");

  const next =
    document.getElementById("next-episode");

  previous.disabled = index <= 0;
  next.disabled = index >= episodes.length - 1;

  previous.onclick = () => {
    if (index > 0) {
      location.href =
        "novel.html?id=" +
        encodeURIComponent(episodes[index - 1].id);
    }
  };

  next.onclick = () => {
    if (index < episodes.length - 1) {
      location.href =
        "novel.html?id=" +
        encodeURIComponent(episodes[index + 1].id);
    }
  };
}

/* =====================================
   起動
===================================== */

async function startSite() {
  try {
    const episodes = await getEpisodes();

    if (document.body.dataset.page === "home") {
      renderHome(episodes);
    }

    if (document.body.dataset.page === "novel") {
      renderNovelList(episodes);

      const id =
        new URLSearchParams(location.search).get("id");

      if (id) {
        renderReader(episodes, id);
      }
    }

  } catch (error) {
    console.error(error);

    const containers = [
      document.getElementById("latest-episode"),
      document.getElementById("episode-list")
    ];

    containers.forEach(container => {
      if (container) {
        container.textContent =
          "作品データを読み込めませんでした。スプレッドシートの公開設定と列名を確認してください。";
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", startSite);
