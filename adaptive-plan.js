/* Plan operations never write history or change the immutable day templates. */
(function () {
  const templates = {
    push: [
      "db_bench",
      "incline_db_bench",
      "db_fly",
      "overhead_db_tri",
      "dip_machine",
      "rope_pushdown",
    ],
    pull: [
      "lat_pulldown",
      "seated_cable_row",
      "seated_lever_row",
      "back_extension_machine",
      "shrug_machine",
      "biceps_machine",
      "db_curl",
      "ab_machine",
    ],
    legs: [
      "barbell_squat",
      "db_rdl",
      "leg_press",
      "seated_leg_curl",
      "seated_leg_extension",
      "calf_raise",
      "lateral_delt_machine",
      "rear_delt_machine",
    ],
  };
  function range(value) {
    const m = String(value)
      .trim()
      .match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);
    if (!m || +m[1] < 1 || +(m[2] || m[1]) < +m[1])
      throw Error("Укажи повторы от 1 до 99, например 8–10");
    return [+m[1], +(m[2] || m[1])];
  }
  function resize(st, count, reps) {
    const [lo, hi] = range(reps);
    if (!Number.isInteger(count) || count < 1 || count > 10)
      throw Error("От 1 до 10 рабочих подходов");
    const typed = DDXStore.typedRows(st.rows),
      working = typed.filter((r) => r.type === "working");
    if (working.slice(count).some((r) => r.d))
      throw Error("Выполненные подходы защищены");
    const retained = new Set(working.slice(0, count));
    st.rows = typed.filter((r) => r.type !== "working" || retained.has(r));
    while (DDXStore.plannedRows(st).length < count)
      st.rows.push({ type: "working", w: "", r: String(lo), e: 0, d: false });
    DDXStore.plannedRows(st)
      .filter((r) => !r.d)
      .forEach((r) => (r.r = String(lo)));
    st.repMin = lo;
    st.repMax = hi;
  }
  const example = [
    ["barbell_squat", 3, "8"],
    ["db_bench", 3, "8–10"],
    ["incline_db_bench", 3, "8–10"],
    ["db_rdl", 3, "8–10"],
    ["pec_deck", 2, "10"],
    ["overhead_db_tri", 2, "8–10"],
    ["rope_pushdown", 2, "10–12"],
  ];
  function combined(main, selected, priority) {
    const a = templates[main] || [];
    const b = [...new Set(selected)].filter(
      (id) => DDXCatalog.get(id) && !a.includes(id),
    );
    const base = a.slice(0, Math.max(1, 9 - b.length));
    const ordered = priority === "missed" ? [...b, ...base] : [...base, ...b];
    const plan = ordered.map((id) => [id, 2, String(DDXCatalog.get(id).reps)]);
    let remaining = 18 - plan.length * 2;
    const preferred =
      priority === "balanced"
        ? plan
        : plan.filter((x) =>
            priority === "missed" ? b.includes(x[0]) : base.includes(x[0]),
          );
    for (const item of [
      ...preferred,
      ...plan.filter((x) => !preferred.includes(x)),
    ]) {
      if (remaining <= 0) break;
      item[1]++;
      remaining--;
    }
    return plan;
  }
  function weekly(history, now = new Date()) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const totals = Object.fromEntries(
      DDXCatalog.items.map((x) => [x.group, 0]),
    );
    for (const s of history)
      if (s.start >= +start && s.start < +end)
        for (const e of s.exercises) {
          const group = DDXCatalog.get(DDXCatalog.identity(e))?.group;
          if (group) totals[group] += DDXStore.workRows(e).length;
        }
    return totals;
  }
  // Equipment-style alternatives are one-off Custom plans. They share the
  // canonical exercise IDs and progression, never change the three base days.
  const dayVariants = {
    push: {
      free: {label:"Свободные веса",description:"Гантели, свободная амплитуда и контроль",plan:[
        ["db_bench",3,"8–10"],["incline_db_bench",3,"8–10"],["db_fly",2,"10–12"],
        ["overhead_db_tri",3,"8–10"],["parallel_dips",2,"8–10"],["db_front_raise",2,"10–12"]]},
      barbell: {label:"Акцент на штангу",description:"Базовые жимы и трицепс",plan:[
        ["barbell_bench",3,"8–10"],["incline_barbell_bench",3,"8–10"],
        ["close_grip_bench",3,"8–10"],["french_press",3,"10–12"],["pec_deck",2,"10–12"]]},
      machine: {label:"Тренажёры",description:"Жимовые и блочные движения",plan:[
        ["chest_press",3,"8–10"],["hammer_chest_press",3,"8–10"],["pec_deck",3,"10–12"],
        ["rope_pushdown",3,"10–12"],["triceps_machine",3,"8–10"]]}
    },
    pull: {
      free: {label:"Свободные веса",description:"Гантели и собственный вес",plan:[
        ["pull_up",3,"6–10"],["one_arm_db_row",3,"8–10"],["db_curl",3,"8–10"],
        ["hammer_curl",3,"10–12"],["back_extension_45",2,"10–12"],["supported_leg_raise",2,"10–12"]]},
      barbell: {label:"Акцент на штангу",description:"Тяги и сгибания со штангой",plan:[
        ["barbell_row",3,"8–10"],["t_bar_row",3,"8–10"],["ez_curl",3,"8–10"],
        ["ez_preacher",3,"8–10"],["body_back_extension",2,"10–12"],["cable_crunch",2,"10–12"]]},
      machine: {label:"Тренажёры",description:"Блоки, рычажные тяги и пресс",plan:[
        ["lat_pulldown",3,"8–10"],["seated_cable_row",3,"8–10"],
        ["seated_lever_row",3,"8–10"],["biceps_machine",3,"8–10"],
        ["cable_curl",2,"10–12"],["ab_machine",2,"10–12"]]}
    },
    legs: {
      free: {label:"Свободные веса",description:"Гантели, выпады и задняя цепь",plan:[
        ["db_rdl",3,"8–10"],["bulgarian_split_squat",3,"8–10"],
        ["db_lunge",3,"8–10"],["db_lateral_raise",3,"10–12"],
        ["back_extension_45",2,"10–12"],["calf_raise",3,"10–12"]]},
      barbell: {label:"Акцент на штангу",description:"Присед, тяга и ягодичный мост",plan:[
        ["barbell_squat",3,"8–10"],["barbell_rdl",3,"8–10"],
        ["hip_thrust",3,"8–10"],["standing_barbell_press",3,"8–10"],
        ["seated_leg_curl",2,"10–12"],["calf_raise",3,"10–12"]]},
      machine: {label:"Тренажёры",description:"Ноги и дельты на тренажёрах",plan:[
        ["lever_seated_leg_press",3,"8–10"],["seated_leg_extension",3,"10–12"],
        ["lying_leg_curl",3,"10–12"],["lateral_delt_machine",3,"8–10"],
        ["rear_delt_machine",3,"10–12"],["seated_calf_raise",3,"10–12"]]}
    }
  };
  function variant(day,style) {
    const source=dayVariants[day]?.[style];
    return source ? {label:source.label,description:source.description,
      plan:source.plan.map(row=>[...row])} : null;
  }
  window.AdaptivePlan = { templates, range, resize, example, combined, weekly, dayVariants, variant };
})();
