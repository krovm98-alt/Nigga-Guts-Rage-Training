const HKEY = "ddx_history_v1";
const safeParse = (s, fallback) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};
const hist = () => {
  try {
    return DDXStore.history();
  } catch (err) {
    el("importStatus").textContent = err.message;
    return [];
  }
};
const names = {
  push: "ГРУДЬ + ТРИЦЕПС",
  pull: "СПИНА + БИЦЕПС",
  legs: "НОГИ + ДЕЛЬТЫ",
};
const el = (id) => document.getElementById(id);
function show() {
  const h = hist().sort((a, b) => b.start - a.start);
  const weekly = el("weekly");
  if (weekly)
    weekly.textContent =
      "Рабочие подходы за текущую неделю · " +
      Object.entries(AdaptivePlan.weekly(h))
        .map(([g, n]) => g + ": " + n)
        .join(" · ");
  el("count").textContent = h.length;
  el("sets").textContent = h.reduce((n, x) => n + DDXStore.metrics(x).work, 0);
  el("last").textContent = h.length
    ? new Date(h[0].start).toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
      })
    : "—";
  const root = el("history");
  root.className = h.length ? "" : "empty";
  root.replaceChildren();
  if (!h.length) {
    root.textContent = "Пока нет завершённых тренировок.";
    return;
  }
  for (const x of h) {
    const d = document.createElement("details");
    d.className = "session";
    const sum = document.createElement("summary");
    sum.textContent =
      (x.name || names[x.kind] || x.kind || "ТРЕНИРОВКА") +
      " · " +
      new Date(x.start).toLocaleDateString("ru-RU");
    const info = document.createElement("small");
    info.textContent =
      DDXStore.metrics(x).work +
      " рабочих подходов · " +
      Math.round(((x.end || x.start) - x.start) / 60000) +
      " мин · " +
      [
        ...new Set(
          x.exercises
            .filter((e) => DDXStore.workRows(e).length)
            .map((e) => DDXCatalog.get(DDXCatalog.identity(e))?.group)
            .filter(Boolean),
        ),
      ].join(", ") +
      " · отказов: " +
      (x.stats?.kk || 0);
    const approvals = document.createElement("p");
    const log = safeParse(
      localStorage.getItem("ddx_progression_approvals_v1"),
      [],
    );
    approvals.textContent = (Array.isArray(log) ? log : [])
      .filter((g) => g.sourceSessionId === x.id)
      .map(
        (g) =>
          "Подтверждена цель: " +
          (DDXCatalog.get(g.exerciseId)?.name || g.exerciseId) +
          " · " +
          g.weight +
          " кг × " +
          g.reps,
      )
      .join("; ");
    const pre = document.createElement("pre");
    pre.textContent = DDXStore.displayText(x.report || "");
    const b = document.createElement("button");
    b.className = "secondary";
    b.textContent = "КОПИРОВАТЬ ОТЧЁТ";
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(
          DDXStore.displayText(x.report || ""),
        );
        b.textContent = "СКОПИРОВАНО";
      } catch {
        alert("Выдели и скопируй текст отчёта вручную");
      }
    };
    const edit = document.createElement("button");
    edit.textContent = "ИЗМЕНИТЬ ПОДХОДЫ";
    edit.onclick = () => editSession(x);
    d.append(
      sum,
      info,
      approvals,
      renderWorkoutAnalysis(WorkoutAnalysis.analyzeWorkout(x, h)),
      pre,
      b,
      edit,
    );
    root.append(d);
  }
}
const prefix = "ddx_";
function allData() {
  const data = {
    format: "ddx-training-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    storage: {},
  };
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(prefix)) data.storage[k] = localStorage.getItem(k);
  }
  return data;
}
// All export methods read the SAME localStorage as the visible Journal.
// They are read-only and never clear, migrate or import stored history.
function backupPayload() {
  const data = allData();
  const records = DDXStore.history(); // fail loudly if the archive is corrupt
  const text = JSON.stringify(data, null, 2);
  return {
    text,
    name: "training-backup-" + new Date().toISOString().slice(0, 10) + ".json",
    count: records.length,
  };
}
function backupStatus(message) {
  el("importStatus").textContent = message;
}
function revealBackup(text) {
  const panel = el("manualBackup");
  el("backupText").value = text;
  panel.open = true;
  return el("backupText");
}
el("manualBackup").addEventListener("toggle", () => {
  if (el("manualBackup").open && !el("backupText").value) {
    try { revealBackup(backupPayload().text); }
    catch (err) { backupStatus("Ошибка чтения истории: " + err.message); }
  }
});
el("selectBackup").onclick = () => {
  const field = el("backupText");
  try { if (!field.value) field.value = backupPayload().text; }
  catch (err) { backupStatus("Ошибка чтения истории: " + err.message); return; }
  field.focus();
  field.select();
  field.setSelectionRange(0, field.value.length);
  backupStatus("JSON выделен. Используй системную команду «Копировать».");
};
el("export").onclick = () => {
  let payload;
  try { payload = backupPayload(); }
  catch (err) { backupStatus("Экспорт невозможен: " + err.message); return; }
  const blob = new Blob([payload.text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = payload.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  backupStatus("Запрошено скачивание (" + payload.count +
    " тренировок). Проверь папку «Загрузки». Если файла нет — используй «Поделиться JSON» или «Копировать JSON».");
};
el("shareBackup").onclick = async () => {
  let payload;
  try { payload = backupPayload(); }
  catch (err) { backupStatus("Экспорт невозможен: " + err.message); return; }
  const file = new File([payload.text], payload.name, {type:"application/json"});
  if (typeof navigator.share !== "function" ||
      (typeof navigator.canShare === "function" &&
        !navigator.canShare({ files: [file] }))) {
    backupStatus("Android не поддерживает передачу JSON-файла из этого окна. Используй «Копировать JSON».");
    return;
  }
  try {
    await navigator.share({ files:[file], title:"Резервная копия NGR" });
    backupStatus("Открылось системное меню передачи: " + payload.count + " тренировок.");
  } catch (err) {
    backupStatus(err.name === "AbortError"
      ? "Передача отменена. Данные не изменены."
      : "Не удалось поделиться файлом. Используй «Копировать JSON»: " + err.message);
  }
};
el("copyBackup").onclick = async () => {
  let payload;
  try { payload = backupPayload(); }
  catch (err) { backupStatus("Экспорт невозможен: " + err.message); return; }
  try {
    if (!navigator.clipboard?.writeText)
      throw Error("Буфер обмена недоступен в этом режиме");
    await navigator.clipboard.writeText(payload.text);
    backupStatus("Скопирован полный JSON (" + payload.count +
      " тренировок). Вставь его в текстовый файл и сохрани с расширением .json.");
  } catch (err) {
    revealBackup(payload.text);
    backupStatus("Автокопирование недоступно: " + err.message +
      ". Открыт текст JSON — нажми «Выделить весь JSON» и скопируй вручную.");
  }
};
el("import").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    if (f.size > 10 * 1024 * 1024) throw Error("Файл больше 10 МБ");
    const data = JSON.parse(await f.text());
    if (
      data.format !== "ddx-training-backup" ||
      data.version !== 1 ||
      !data.storage ||
      typeof data.storage !== "object" ||
      Array.isArray(data.storage)
    )
      throw Error("Неподдерживаемый формат");
    const entries = DDXStore.validateBackup(data);
    if (
      !confirm(
        "Восстановить " +
          entries.length +
          " записей? Совпадающие записи будут заменены, история объединена по ID. Сначала экспортируй текущую копию.",
      )
    )
      return;
    DDXStore.restore(data);
    el("importStatus").textContent = "Данные восстановлены. История обновлена.";
    show();
  } catch (err) {
    el("importStatus").textContent = "Ошибка: " + err.message;
  } finally {
    e.target.value = "";
  }
};
show();
window.addEventListener("pageshow", show);
window.addEventListener("storage", show);
function editSession(original) {
  const draft = JSON.parse(JSON.stringify(original));
  const form = document.createElement("form");
  form.className = "panel";
  const title = document.createElement("h2");
  title.textContent =
    "Редактирование · " + new Date(draft.start).toLocaleString("ru-RU");
  form.append(title);
  for (const e of draft.exercises) {
    const field = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = e.replacement || e.name;
    field.append(legend);
    const skip = document.createElement("label"),
      check = document.createElement("input");
    check.type = "checkbox";
    check.checked = !!e.skipped;
    check.onchange = () => (e.skipped = check.checked);
    skip.append(check, " Пропущено");
    field.append(skip);
    e.rows = DDXStore.typedRows(e.rows);
    const identity = document.createElement("select");
    identity.setAttribute("aria-label", "Фактическое упражнение");
    const unknown = document.createElement("option");
    unknown.value = "";
    unknown.textContent = "Оставить исходное название";
    identity.append(unknown);
    for (const x of DDXCatalog.items) {
      const o = document.createElement("option");
      o.value = x.id;
      o.textContent = x.name;
      identity.append(o);
    }
    identity.value = DDXCatalog.identity(e) || "";
    identity.onchange = () => {
      const x = DDXCatalog.get(identity.value);
      if (x) {
        e.previousExerciseId = e.exerciseId;
        e.exerciseId = x.id;
        e.name = x.name;
        e.replacement = "";
        e.unit = x.unit;
        e.equipment = x.equipment;
        e.side = false;
      }
    };
    field.append(identity);
    e.rows.forEach((r, i) => {
      const line = document.createElement("div");
      line.className = "edit-row";
      const label = document.createElement("span");
      label.textContent = "Подход " + (i + 1);
      const type = document.createElement("select");
      type.setAttribute("aria-label", "Тип подхода");
      for (const [v, t] of [
        ["trial", "Пробный"],
        ["working", "Рабочий"],
        ["task", "Задача"],
      ]) {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = t;
        type.append(o);
      }
      type.value = r.type;
      type.onchange = () => (r.type = type.value);
      line.append(type);
      const skipRow = document.createElement("input");
      skipRow.type = "checkbox";
      skipRow.checked = !!r.skipped;
      skipRow.setAttribute("aria-label", "Пропустить подход");
      skipRow.onchange = () => (r.skipped = skipRow.checked);
      line.append(skipRow);
      if (r.type === "trial") {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Удалить ошибочную пробу";
        remove.onclick = () => {
          if (
            confirm(
              "Удалить ошибочную пробу? Исходная запись сохранится при сохранении изменений.",
            )
          ) {
            e.rows = e.rows.filter((v) => v !== r);
            line.remove();
          }
        };
        line.append(remove);
      }
      line.append(label);
      for (const [key, text] of [
        ["w", "Вес"],
        ["r", "Повторы"],
        ["e", "Сложность 0–6"],
      ]) {
        const l = document.createElement("label");
        l.textContent = text;
        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.value = r[key];
        input.oninput = () =>
          (r[key] = key === "e" ? Number(input.value) : input.value);
        l.append(input);
        line.append(l);
      }
      const done = document.createElement("input");
      done.type = "checkbox";
      done.checked = r.d;
      done.setAttribute("aria-label", "Подход выполнен");
      done.onchange = () => (r.d = done.checked);
      line.append(done);
      field.append(line);
    });
    const notes = document.createElement("textarea");
    notes.setAttribute("aria-label", "Заметки " + e.name);
    notes.value = e.notes || "";
    notes.oninput = () => (e.notes = notes.value);
    field.append(notes);
    form.append(field);
  }
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const save = document.createElement("button");
  save.textContent = "СОХРАНИТЬ ИЗМЕНЕНИЯ";
  save.type = "submit";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "ОТМЕНА";
  cancel.onclick = () => form.remove();
  form.append(save, cancel, status);
  form.onsubmit = (ev) => {
    ev.preventDefault();
    try {
      if (
        !DDXStore.validSession(draft) ||
        draft.exercises.some(
          (e) =>
            DDXStore.workRows(e).length !==
              DDXStore.plannedRows(e).filter((r) => r.d && !r.skipped).length &&
            !e.skipped,
        )
      )
        throw Error("Проверь вес, повторы и сложность");
      if (
        !confirm(
          "Обновить запись? Исходная версия сохранится в резервной записи.",
        )
      )
        return;
      const h = DDXStore.history(),
        at = h.findIndex((s) => s.id === draft.id);
      if (at < 0) throw Error("Запись больше не существует");
      if (JSON.stringify(h[at]) !== JSON.stringify(original))
        throw Error(
          "Запись изменилась в другой вкладке. Открой редактор заново.",
        );
      draft.stats = {
        ...DDXStore.metrics(draft),
        rep: draft.exercises.filter((e) => e.replacement).length,
      };
      draft.report = [
        new Date(draft.start).toLocaleString("ru-RU"),
        ...draft.exercises.map(
          (e) =>
            (e.replacement || e.name) +
            ": " +
            (e.skipped
              ? "пропущено"
              : e.rows
                  .filter((r) => r.d || r.skipped)
                  .map(
                    (r) =>
                      (r.type === "trial" ? "Проба: " : "Рабочий: ") +
                      (r.skipped
                        ? "пропущен"
                        : r.w + "×" + r.r + " · сложность " + r.e),
                  )
                  .join(", ")) +
            " " +
            (e.notes || ""),
        ),
      ].join("\n");
      draft.updatedAt = Date.now();
      localStorage.setItem(
        "ddx_history_revision_" + Date.now(),
        JSON.stringify(h[at]),
      );
      h[at] = draft;
      localStorage.setItem(HKEY, JSON.stringify(h));
      let targets;
      try {
        targets =
          JSON.parse(localStorage.getItem("ddx_next_targets_v1") || "{}") || {};
      } catch {
        targets = {};
      }
      const ids = new Set(
        [...original.exercises, ...draft.exercises].map((e) =>
          DDXCatalog.identity(e),
        ),
      );
      for (const id of Object.keys(targets))
        if (ids.has(id)) delete targets[id];
      localStorage.setItem("ddx_next_targets_v1", JSON.stringify(targets));
      form.remove();
      show();
    } catch (err) {
      status.textContent = err.message;
    }
  };
  el("history").prepend(form);
  form.scrollIntoView();
}

function renderWorkoutAnalysis(result) {
  const box = document.createElement("details");
  box.className = "workout-analysis";
  const heading = document.createElement("summary");
  heading.textContent = "Краткий анализ · " + result.summary;
  const source = document.createElement("small");
  source.textContent = "Локальный разбор по правилам · без внешней нейросети";
  box.append(heading, source);
  for (const [title, lines] of [
    ["Что хорошо", result.good],
    ["На что обратить внимание", result.attention],
    ["Что делать дальше", result.next],
  ]) {
    const h = document.createElement("h3");
    h.textContent = title;
    const ul = document.createElement("ul");
    for (const line of lines) {
      const li = document.createElement("li");
      li.textContent = DDXStore.displayText(line);
      ul.append(li);
    }
    box.append(h, ul);
  }
  return box;
}

/* Read-only on-device audit: no upload, no changes to past workouts. */
el("auditButton").onclick = () => {
  const box = el("auditResult");
  box.replaceChildren();
  let audit;
  try { audit = TrainingAudit.summarize(DDXStore.history()); }
  catch (err) { box.textContent = "Аудит недоступен: " + err.message; return; }
  const header = document.createElement("p");
  header.textContent = audit.sessions + " тренировок · " + audit.workSets +
    " фактических рабочих подходов · " + audit.exercises + " упражнений";
  box.append(header);
  if (audit.sourceOnly || audit.stale) {
    const warning=document.createElement("p");
    warning.className="notice";
    warning.setAttribute("role","alert");
    warning.textContent=(
      audit.sourceOnly
        ? "В журнале только исходная запись, добавленная по прошлому отчёту. "
        : ""
    ) + (
      audit.stale
        ? "Последняя завершённая тренировка более 21 дня назад. "
        : ""
    ) + "Эти данные нельзя считать актуальной калибровкой рабочего веса. Проверь, в каком браузере или установленной копии приложения сохранена полная история. Не восстанавливай старый JSON поверх более полного журнала.";
    box.append(warning);
  }
  if (!audit.items.length) {
    const p = document.createElement("p");
    p.textContent = "Завершённых рабочих подходов пока нет.";
    box.append(p);
    return;
  }
  for(const item of audit.items) {
    const row = document.createElement("div");
    row.className="session";
    const title=document.createElement("strong");
    title.textContent=item.name;
    const fact=document.createElement("small");
    fact.textContent="Последний факт: "+item.lastWeight+" кг × "+item.lastReps+
      " · сложность "+(item.effort||"не указана")+"/6 · "+
      new Date(item.start).toLocaleDateString("ru-RU")+
      " · единицы: "+item.unit;
    row.append(title,fact);
    if(item.seeded){const mark=document.createElement("small");mark.textContent="Исходная запись по старому отчёту; не результат последней тренировки.";row.append(mark);}
    if(item.mismatched || item.pain || item.inconsistent || !item.completed || item.effort>=5) {
      const warn=document.createElement("p");
      warn.textContent="Проверить: "+[
        item.mismatched&&"единицы/тренажёр отличаются",
        item.pain&&"есть отметка о дискомфорте",
        item.inconsistent&&"разные веса в подходах",
        !item.completed&&"неполный объём",
        item.effort>=5&&"высокое усилие — не повышать автоматически"
      ].filter(Boolean).join("; ");
      row.append(warn);
    }
    box.append(row);
  }
  if(audit.unknown.length) {
    const warning=document.createElement("p");
    warning.textContent="Неопознанные упражнения в истории ("+audit.unknown.length+
      "): "+audit.unknown.map(x=>x.name).join("; ")+
      ". Проверь корректность названий через редактор истории.";
    box.append(warning);
  }
};
