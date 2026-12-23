const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
function setup() {
  const data = {};
  const c = {window:{},localStorage:{
    getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v}
  }};
  vm.createContext(c);
  for(const f of ["catalog","storage","exercise-weight-estimator","session-progression"]) {
    vm.runInContext(fs.readFileSync(f+".js","utf8"),c);
    Object.assign(c,c.window);
  }
  return {c,data};
}
function history(c,id,weight,effort=4) {
  const x=c.DDXCatalog.get(id),r={type:"working",w:String(weight),r:"8",e:effort,d:true};
  return [{id:"h1",kind:"push",start:Date.now()-86400000,end:Date.now()-86000000,
    exercises:[{id,exerciseId:id,name:x.name,unit:x.unit,equipment:x.equipment,rows:[r,{...r},{...r}]}]}];
}
test("hard last set is a visible observed working load, never a progression approval",()=>{
  const {c}=setup(),h=history(c,"pec_deck",54,5);
  const e=c.ExerciseEstimator.estimateWorkingWeight({exerciseId:"pec_deck",history:h});
  assert.equal(e.estimatedWeight,54);
  assert.equal(e.confidence,"low");
  assert.equal(e.requiresCalibration,false);
});
test("unseen same-unit same-group machine receives conservative labelled starting weight",()=>{
  const {c}=setup(),h=history(c,"chest_press",41,2);
  const id=c.DDXCatalog.items.find(x=>x.group==="Грудь" && x.equipmentType===c.DDXCatalog.get("chest_press").equipmentType &&
    x.unit===c.DDXCatalog.get("chest_press").unit && x.id!=="chest_press" && !h[0].exercises.some(e=>e.exerciseId===x.id)).id;
  const e=c.ExerciseEstimator.estimateWorkingWeight({exerciseId:id,history:h});
  assert.equal(e.confidence,"low");
  assert.ok(e.estimatedWeight>0&&e.estimatedWeight<41);
  assert.match(e.reason,/ПРОБНЫЙ ОРИЕНТИР/);
  assert.equal(e.requiresCalibration,true);
  dataGuard(c,h,id);
});
function dataGuard(c,history,id) {
  c.localStorage.setItem(c.DDXStore.HKEY, JSON.stringify(history));
  const state={rows:[{type:"working",w:"",r:"10",e:0,d:false}],
    trialEnabled:false,repMin:10};
  assert.equal(c.SessionProgression.prefill({exerciseId:id},state),false);
  assert.equal(state.rows[0].w,"");
}
test("saved draft receives only missing weights; manual or completed rows stay unchanged",()=>{
  const {c,data}=setup(),h=history(c,"pec_deck",54,4);
  data[c.DDXStore.HKEY]=JSON.stringify(h);
  const st={rows:[
    {type:"working",w:"",r:"10",d:false,e:0},
    {type:"working",w:"44",r:"10",d:false,e:0,manualWeight:true},
    {type:"working",w:"",r:"10",d:false,e:0}
  ],repMin:10,trialEnabled:false};
  assert.equal(c.SessionProgression.prefill({exerciseId:"pec_deck"},st),true);
  assert.equal(st.rows[0].w,"54");
  assert.equal(st.rows[1].w,"44");
  assert.equal(st.rows[2].w,"54");
});

test("real Supine Press history is recognized in kg per side, not converted to two sides",()=>{
  const {c,data}=setup(),x=c.DDXCatalog.get("supine_lever_press");
  assert.equal(x.unit,"вес на сторону");
  const now=Date.now();
  const hist=[{id:"supine-21",kind:"custom",start:now-86400000,end:now-86300000,
    exercises:[{id:"supine",exerciseId:x.id,name:x.name,unit:"вес на сторону",
      equipment:x.equipment,side:true,
      rows:[
        {type:"trial",w:"10",r:"12",e:1,d:true},
        {type:"working",w:"30",r:"9",e:3,d:true},
        {type:"working",w:"35",r:"9",e:4,d:true},
        {type:"working",w:"35",r:"9",e:5,d:true}
      ]}]}];
  data[c.DDXStore.HKEY]=JSON.stringify(hist);
  const rec=c.DDXCatalog.reliable(x.id,{},hist);
  assert.ok(rec.last);
  assert.equal(rec.weight,null); // heavy and varying loads: no progression approval
  const estimate=c.ExerciseEstimator.estimateWorkingWeight({exerciseId:x.id,history:hist,now});
  assert.equal(estimate.estimatedWeight,30);
  assert.equal(estimate.confidence,"low");
  assert.match(estimate.reason,/Последний фактический/);
  const state={rows:[{type:"working",w:"",r:"9",e:0,d:false}],
    repMin:9,trialEnabled:false,side:false};
  assert.equal(c.SessionProgression.prefill({exerciseId:x.id},state),true);
  assert.equal(state.rows[0].w,"30");
  assert.equal(state.workingSource.confidence,"low");
  const invalidOther=c.ExerciseEstimator.estimateWorkingWeight({
    exerciseId:"chest_press",
    history:[{...hist[0],exercises:[{...hist[0].exercises[0],
       exerciseId:"chest_press",unit:"вес на сторону"}]}],now});
  assert.equal(invalidOther.estimatedWeight,null);
});

test("catalog shows actual delt-machine and lever-row logs instead of pretending no history",()=>{
  const {c,data}=setup(),today=Date.now();
  const make=(id,weight)=>{
    const x=c.DDXCatalog.get(id);
    return {id:"session-"+id,kind:"pull",start:today-100000,end:today-50000,
      exercises:[{id,exerciseId:id,name:x.name,unit:x.unit,equipment:x.equipment,
        rows:[1,2,3].map(()=>({type:"working",w:String(weight),r:"10",e:3,d:true}))}]};
  };
  data[c.DDXStore.HKEY]=JSON.stringify([make("lateral_delt_machine",18),make("one_arm_machine_row",20)]);
  for (const [id,weight] of [["lateral_delt_machine","18×10"],["one_arm_machine_row","20×10"]]) {
    const text=c.DDXCatalog.summary(c.DDXCatalog.get(id));
    assert.match(text,/Выполнялось: фактический вес известен|Выполнялось: есть подтверждённая/);
    assert.ok(text.includes(weight),id+": "+text);
    assert.ok(!text.includes("Нет подтверждённых рабочих подходов"),text);
  }
  // An ambiguous machine scale must still NOT become an approved load.
  const rec=c.DDXCatalog.reliable("lateral_delt_machine");
  assert.equal(rec.weight,null);
});
