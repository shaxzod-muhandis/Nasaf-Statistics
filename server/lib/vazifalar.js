// ═══════════════════════════════════════════════════════════════════════
// MEHMON REJIMI — loyihalar o'rniga vazifalar doskasi (2026-11-30)
//
// Ofisga begona odam (mijoz, mehmon) kelsa, televizordagi loyihalar
// kartalari — qaysi mijoz rejadan qancha ortda ekani — ko'rinmasligi
// kerak. Xodim botdagi «📺 TV ekran» tugmasini bosadi, Tracker
// `app_settings` jadvaliga `tv_ekran_rejimi` yozadi, TV esa uni har
// necha soniyada o'qib, loyihalar panelini vazifalar doskasi bilan
// almashtiradi. Mehmon ketgach o'sha tugma bilan qaytariladi.
//
// Bu fayl bazaga YOZMAYDI — rejimni faqat Tracker bot'i o'zgartiradi.
//
// Doska Tracker'ning Vazifalar bo'limi (private/app.html →
// taskBoardColumn, tbDueInfo, tagColor, sortTasksForBoard) bilan bir
// xil qoidada yig'iladi. U yerda o'zgarsa — shu yerda ham.
// ═══════════════════════════════════════════════════════════════════════

const db = require("./db");
const { todayTashkent, dayDiff } = require("./dates");

const REJIM_KALIT = "tv_ekran_rejimi";
const REJIMLAR = ["loyihalar", "vazifalar"];

async function getScreenMode() {
  const r = await db.query(`select value from app_settings where key = $1`, [REJIM_KALIT]);
  const v = r.rows[0] && r.rows[0].value;
  const rejim = v && typeof v === "object" ? v.rejim : v;
  return REJIMLAR.includes(rejim) ? rejim : "loyihalar";
}

// Teg ranglari — Tracker'dagi TAG_PALETTE ning yorug' temadagi
// qiymatlari (app.html :root). Oxirgisi kulrang — faqat zaxira.
const TAG_PALETTE = [
  { bg: "#fbf1e4", ink: "#8a5a1a" },
  { bg: "#e9f5f1", ink: "#1e6b57" },
  { bg: "#ebf3fa", ink: "#23608f" },
  { bg: "#efedfb", ink: "#4b41a8" },
  { bg: "#faecf3", ink: "#92345f" },
  { bg: "#e9f7ee", ink: "#16a34a" },
  { bg: "#f1f3f6", ink: "#374151" },
];
const TAG_COLOR_BY_NAME = { Montaj: 2, Dizayn: 4, Reels: 1, Syomka: 0, Stories: 3, Post: 5, Matn: 6 };

function tagColor(name, saqlangan) {
  if (saqlangan != null && TAG_PALETTE[Number(saqlangan)]) return TAG_PALETTE[Number(saqlangan)];
  if (name in TAG_COLOR_BY_NAME) return TAG_PALETTE[TAG_COLOR_BY_NAME[name]];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return TAG_PALETTE[h % (TAG_PALETTE.length - 1)];
}

const PRIORITY = {
  urgent: { label: "Shoshilinch", color: "#dc2626" },
  high: { label: "Yuqori", color: "#dc2626" },
  medium: { label: "O'rta", color: "#a45f08" },
  low: { label: "Past", color: "#8b929c" },
};
const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3, no_priority: 4 };

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const MONTHS_SHORT = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];

function ymd(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return { y, m, d };
}
// Vaqt belgisini Toshkent sanasiga ("YYYY-MM-DD") aylantiradi.
function tashkentDate(ts) {
  return new Date(new Date(ts).getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Tracker → tbDueInfo bilan bir xil matn va rang.
function dueInfo(t, bugun) {
  if (t.status === "done") {
    const d = t.completed_at ? tashkentDate(t.completed_at) : t.due_date;
    if (!d) return { text: "—", cls: "norm" };
    const p = ymd(d);
    return { text: `${p.d}-${MONTHS[p.m - 1]}`, cls: "norm" };
  }
  if (!t.due_date) return { text: t.status === "backlog" ? "Navbatda" : "Muddatsiz", cls: "norm" };
  const diff = dayDiff(bugun, t.due_date);
  const cls = diff < 0 ? "late" : diff <= 2 ? "soon" : "norm";
  if (t.start_date && t.start_date !== t.due_date) {
    const a = ymd(t.start_date);
    const b = ymd(t.due_date);
    const text = a.y === b.y && a.m === b.m
      ? `${a.d}–${b.d} ${MONTHS_SHORT[b.m - 1]}`
      : `${a.d} ${MONTHS_SHORT[a.m - 1]} – ${b.d} ${MONTHS_SHORT[b.m - 1]}`;
    return { text, cls };
  }
  if (t.start_date) {
    const a = ymd(t.start_date);
    return { text: `${a.d} ${MONTHS_SHORT[a.m - 1]}`, cls };
  }
  if (diff < 0) return { text: `${-diff} kun kechikdi`, cls: "late" };
  if (diff === 0) return { text: "Bugun", cls: "late" };
  if (diff <= 2) return { text: `${diff} kun qoldi`, cls: "soon" };
  return { text: `${diff} kun`, cls: "norm" };
}

// Tracker → taskBoardColumn. «Bajarildi» — faqat oxirgi 7 kun;
// bajarilmagan/bekor qilinganlar va eski bajarilganlar (Arxiv) TV'da yo'q.
function boardColumn(t, bugun) {
  if (t.status === "backlog" || t.status === "todo") return "assigned";
  if (t.status === "in_progress") return "in_progress";
  if (t.status === "review") return "review";
  if (t.status === "done") {
    if (!t.completed_at) return null;
    return dayDiff(tashkentDate(t.completed_at), bugun) >= 7 ? null : "done";
  }
  return null;
}

const COLUMNS = [
  { key: "assigned", label: "Biriktirilgan" },
  { key: "in_progress", label: "Jarayonda" },
  { key: "review", label: "Tekshiruvda" },
  { key: "done", label: "Bajarildi" },
];

async function getTasksBoard() {
  const bugun = todayTashkent();
  const r = await db.query(
    `select t.id, t.title, t.status, t.priority, t.start_date, t.due_date, t.completed_at, t.created_at,
            p.label as project_label,
            (select json_build_object('name', tg.name, 'color', tg.color)
               from task_tags tt join tags tg on tg.id = tt.tag_id
              where tt.task_id = t.id
              order by tg.name limit 1) as tag,
            coalesce((
              select json_agg(json_build_object(
                       'name', coalesce(nullif(trim(concat(u.first_name, ' ', u.last_name)), ''), u.full_name, u.username),
                       'avatarUrl', u.avatar_url
                     ) order by ta.position, u.username)
                from task_assignees ta join users u on u.id = ta.user_id
               where ta.task_id = t.id
            ), '[]'::json) as assignees
       from tasks t
       left join projects p on p.id = t.project_id
      where t.status in ('backlog', 'todo', 'in_progress', 'review')
         or (t.status = 'done' and t.completed_at > now() - interval '8 days')`,
  );

  const byCol = { assigned: [], in_progress: [], review: [], done: [] };
  for (const t of r.rows) {
    const col = boardColumn(t, bugun);
    if (!col) continue;
    const tag = t.tag ? { name: t.tag.name, ...tagColor(t.tag.name, t.tag.color) } : null;
    const pri = PRIORITY[t.priority] || null;
    const due = dueInfo(t, bugun);
    byCol[col].push({
      title: t.title,
      tag,
      priority: pri,
      projectLabel: t.project_label || "Umumiy",
      dueText: due.text,
      dueCls: due.cls,
      done: t.status === "done",
      assignees: (t.assignees || []).slice(0, 3).map((a) => ({
        initial: String(a.name || "?").trim().slice(0, 1).toUpperCase(),
        avatarUrl: a.avatarUrl || null,
      })),
      _due: t.due_date || "9999-12-31",
      _pri: PRIORITY_RANK[t.priority] ?? 4,
      _done: t.completed_at ? new Date(t.completed_at).getTime() : 0,
      _yangi: new Date(t.created_at).getTime(),
    });
  }

  // Tracker'dagi standart saralash — «Muddat»: avval muddat, keyin
  // ustuvorlik, teng bo'lsa — yangi ochilgani oldin (API tartibi).
  // «Bajarildi»da eng yangisi tepada.
  for (const k of Object.keys(byCol)) {
    byCol[k].sort((a, b) =>
      k === "done" ? b._done - a._done : a._due.localeCompare(b._due) || a._pri - b._pri || b._yangi - a._yangi,
    );
    byCol[k].forEach((x) => { delete x._due; delete x._pri; delete x._done; delete x._yangi; });
  }

  const columns = COLUMNS.map((c) => ({ key: c.key, label: c.label, tasks: byCol[c.key] }));
  const openCount = byCol.assigned.length + byCol.in_progress.length + byCol.review.length;
  return { columns, openCount };
}

module.exports = { getScreenMode, getTasksBoard };
