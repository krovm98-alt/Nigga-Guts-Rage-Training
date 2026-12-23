/* A deliberately limited estimator: no strength-transfer coefficients between machines. */
(function () {
  const PREFS = "ddx_exercise_preferences_v1";
  function preferences() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) || "{}");
      return p && typeof p === "object" && !Array.isArray(p) ? p : {};
    } catch {
      return {};
    }
  }
  function updatePreference(id, patch) {
    const all = preferences();
    all[id] = { ...all[id], ...patch };
    localStorage.setItem(PREFS, JSON.stringify(all));
  }
  function estimateWorkingWeight({
    exerciseId,
    history = [],
    recentPerformance,
    equipment,
    targetReps,
    now = Date.now(),
  }) {
    const x = DDXCatalog.get(exerciseId),
      result = {
        estimatedWeight: null,
        range: null,
        confidence: "low",
        sourceExerciseIds: [],
        reason: "Вес требует калибровки",
        requiresCalibration: true,
      };
    if (!x) return result;
    if(recentPerformance && (recentPerformance.pain || recentPerformance.skipped || recentPerformance.incomplete || recentPerformance.effort>=4))
      return {...result,reason:'Текущее самочувствие или выполнение требует ручной проверки нагрузки'};
    if (equipment && equipment !== x.equipment)
      return {
        ...result,
        reason: "Оборудование отличается. Вес требует калибровки",
      };
    if (exerciseId === "lateral_delt_machine" || x.unit.includes("противовес"))
      return {
        ...result,
        reason: "Неоднозначная шкала нагрузки: выбери вес вручную",
      };
    const recent = DDXCatalog.reliable(exerciseId, {}, history);
    if (recent.last) {
      if (recent.weight === null) {
        // A hard or incomplete session is still evidence of the load actually
        // used; it is NOT proof that the load should be increased.
        const e = recent.last.e;
        const observed = DDXStore.workRows(e)
          .filter((r) => r.d && !r.skipped &&
            Number.isFinite(DDXStore.num(r.w)) && DDXStore.num(r.w) > 0 &&
            Number.isFinite(DDXStore.num(r.r)) && DDXStore.num(r.r) > 0);
        const hurt = /боль|болит|дискомфорт|чувствуется/i.test(
          [e.notes, ...(e.tags || []), ...(e.why || [])].join(" "));
        const compatible = !hurt && !e.skipped &&
          (!e.side || x.unit === "вес на сторону") &&
          (!e.unit || e.unit === x.unit) &&
          (!e.equipment || e.equipment === x.equipment);
        const age = (now - recent.last.s.start) / 86400000;
        if (compatible && observed.length && age >= 0 && age <= 60) {
          return {
            ...result, estimatedWeight: Math.min(...observed.map(r => DDXStore.num(r.w))),
            confidence: "low", sourceExerciseIds: [exerciseId],
            requiresCalibration: false,
            reason: "Последний фактический рабочий вес (не подтверждён для повышения). " +
              recent.reason + ". При тяжёлом усилии снизь нагрузку.",
          };
        }
        return {
          ...result,
          sourceExerciseIds: [exerciseId],
          reason: recent.reason,
        };
      }
      const age = (now - recent.last.s.start) / 86400000;
      const compatibleReps = !targetReps || targetReps <= recent.reps + 1;
      if (age < 0 || age > 60 || !compatibleReps)
        return {
          ...result,
          sourceExerciseIds: [exerciseId],
          reason:
            "Результат устарел или целевые повторы изменились. Проверь нагрузку пробой.",
        };
      return {
        ...result,
        estimatedWeight: recent.weight,
        confidence: "high",
        sourceExerciseIds: [exerciseId],
        requiresCalibration: false,
        reason:
          "Подтверждённая история этого упражнения · " +
          new Date(recent.last.s.start).toLocaleDateString("ru-RU"),
      };
    }
    const ref = preferences()[exerciseId]?.reference;
    if (
      ref &&
      Number.isFinite(ref.weight) &&
      ref.weight >= 0 &&
      ref.unit === x.unit &&
      ref.equipment === x.equipment
    )
      return {
        ...result,
        estimatedWeight: ref.weight,
        confidence: "medium",
        sourceExerciseIds: [exerciseId],
        requiresCalibration: false,
        reason: "Сохранённый вручную рабочий ориентир этого упражнения",
      };
    const sources = x.compatibleExerciseIds
      .map((id) => ({
        x: DDXCatalog.get(id),
        r: DDXCatalog.reliable(id, {}, history),
      }))
      .filter(
        (v) =>
          v.r.last &&
          now >= v.r.last.s.start &&
          v.r.weight !== null &&
          now - v.r.last.s.start < 60 * 86400000,
      );
    if (sources.length) {
      result.sourceExerciseIds = sources.map((v) => v.x.id);
      result.reason =
        "Есть результаты близких упражнений: " +
        sources.map((v) => v.x.name).join(", ") +
        ". Они не подтверждают нагрузку на другом движении или тренажёре.";
      const compatible = sources.filter(
        (v) =>
          v.x.equipmentType === "гантели" &&
          x.equipmentType === "гантели" &&
          v.x.unit === x.unit,
      );
      const observed = compatible
        .flatMap((v) =>
          [DDXStore.trialRow(v.r.last.e), ...DDXStore.workRows(v.r.last.e)]
            .filter((r) => r?.d && r.e >= 1 && r.e <= 3)
            .map((r) => DDXStore.num(r.w)),
        )
        .filter((w) => w > 0 && Number.isFinite(w));
      if (observed.length > 1) {
        result.range = [Math.min(...observed), Math.max(...observed)];
        result.reason +=
          " Показан диапазон наблюдавшихся весов гантели, а не прогноз рабочего веса. Нужна проверка.";
      }
    }
    // For an unseen movement, only offer a numeric *starting experiment*
    // if the same muscle group, load unit and broad equipment type have
    // recorded comparable quantities. No barbell/dumbbell/bodyweight conversion.
    // Machines with different leverage are NOT equivalent: the 50% factor is
    // intentionally conservative and labelled low-confidence, not a prediction.
    const comparable = DDXCatalog.items
      .filter(v => v.id !== x.id && v.group === x.group &&
        v.unit === x.unit && v.equipmentType === x.equipmentType)
      .map(v => ({ x:v, r:DDXCatalog.reliable(v.id, {}, history) }))
      .filter(v => v.r.last && v.r.weight !== null &&
        now >= v.r.last.s.start &&
        now - v.r.last.s.start < 60 * 86400000);
    if (comparable.length && !x.unit.includes("противовес")) {
      const values = comparable.map(v => v.r.weight).filter(w => w > 0);
      if (values.length) {
        const minimum = Math.min(...values);
        const ratio = x.equipmentType === "гантели" ? 0.65 : 0.5;
        const tentative = Math.max(1, Math.floor(minimum * ratio));
        return {
          ...result, estimatedWeight:tentative,
          range:[tentative, minimum],
          sourceExerciseIds:comparable.map(v => v.x.id),
          confidence:"low", requiresCalibration:true,
          reason:"ПРОБНЫЙ ОРИЕНТИР по другой нагрузке той же группы ("+
            comparable.map(v => v.x.name).join(", ")+
            "). Вес тренажёра может существенно отличаться; начни осторожно и откалибруй.",
        };
      }
    }
    return result;
  }
  window.ExerciseEstimator = {
    estimateWorkingWeight,
    preferences,
    updatePreference,
    PREFS,
  };
})();
