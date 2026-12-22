/* Read-only training audit. Never edit user history or target approvals. */
(function(){
  function summarize(history,now=Date.now()){
    const exercises=new Map(),unknown=new Map();
    const sessions=(history||[]).filter(s=>Number.isFinite(s.start)&&s.start<=now)
      .sort((a,b)=>a.start-b.start);
    let workSets=0;
    for(const s of sessions){
      for(const ex of s.exercises||[]){
        const id=DDXCatalog.identity(ex),catalog=DDXCatalog.get(id);
        const rows=DDXStore.workRows(ex);
        workSets+=rows.length;
        if(!catalog){
          if(rows.length)unknown.set(id,{id,name:ex.replacement||ex.name||id,
            sets:(unknown.get(id)?.sets||0)+rows.length});
          continue;
        }
        if(!rows.length)continue;
        const weights=rows.map(r=>DDXStore.num(r.w)).filter(Number.isFinite);
        const last=rows.at(-1),value={
          exerciseId:id,name:catalog.name,group:catalog.group,sets:rows.length,
          lastWeight:DDXStore.num(last.w),lastReps:DDXStore.num(last.r),
          effort:last.e,start:s.start,
          unit:ex.unit||catalog.unit,equipment:ex.equipment||catalog.equipment,
          mismatched:!!((ex.unit&&ex.unit!==catalog.unit)||
            (ex.equipment&&ex.equipment!==catalog.equipment)),
          pain:/боль|болит|дискомфорт/i.test([ex.notes,...(ex.tags||[]),...(ex.why||[])].join(" ")),
          inconsistent:weights.length>1&&new Set(weights).size>1,
          completed:DDXStore.plannedRows(ex).every(r=>r.skipped||r.d)
        };
        exercises.set(id,value); // most recent actual record wins
      }
    }
    const items=[...exercises.values()].sort((a,b)=>a.group.localeCompare(b.group,"ru")||a.name.localeCompare(b.name,"ru"));
    return {sessions:sessions.length,workSets,exercises:items.length,items,
      unknown:[...unknown.values()],generatedAt:now};
  }
  window.TrainingAudit={summarize};
})();