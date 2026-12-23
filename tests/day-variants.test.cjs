const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
function setup(){
  const storage=new Map();
  const c={window:{},localStorage:{
    getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),
  }};
  vm.createContext(c);
  for(const name of ["catalog","storage","adaptive-plan","training-audit"]){
    vm.runInContext(fs.readFileSync(name+".js","utf8"),c);
    Object.assign(c,c.window);
  }
  return c;
}
test("nine day/style variants exist, use canonical catalog IDs and reasonable set totals",()=>{
  const c=setup();
  assert.equal(Object.keys(c.AdaptivePlan.dayVariants).length,3);
  for(const day of ["push","pull","legs"]){
    assert.equal(Object.keys(c.AdaptivePlan.dayVariants[day]).length,3);
    for(const style of ["free","barbell","machine"]){
      const v=c.AdaptivePlan.variant(day,style);
      assert.ok(v&&v.plan.length>=4);
      const ids=v.plan.map(r=>r[0]);
      assert.equal(new Set(ids).size,ids.length);
      const total=v.plan.reduce((n,r)=>n+r[1],0);
      assert.ok(total>=12&&total<=21,day+" "+style+" = "+total);
      for(const [id,sets] of v.plan){
        assert.ok(c.DDXCatalog.get(id),id+" missing");
        assert.ok(sets>=1&&sets<=10);
      }
    }
  }
  assert.equal(c.AdaptivePlan.variant("push","unknown"),null);
});
test("45-degree hyper and plate-loaded seated press do not share canonical identity",()=>{
  const c=setup();
  assert.equal(c.DDXCatalog.items.length,85);
  const a=c.DDXCatalog.get("back_extension_45");
  const b=c.DDXCatalog.get("lever_seated_leg_press");
  assert.notEqual(a.unit,c.DDXCatalog.get("back_extension_machine").unit);
  assert.notEqual(b.unit,c.DDXCatalog.get("leg_press").unit);
  assert.equal(a.weight,null);
  assert.equal(b.weight,null);
  assert.equal(c.DDXCatalog.identity({exerciseId:a.id}),a.id);
});
test("read-only audit reports true working sets and detects unrecognized exercises",()=>{
  const c=setup(),now=Date.now();
  const h=[{id:"s",kind:"custom",start:now-60000,end:now-1000,
    exercises:[
      {id:"test",name:"Жим штанги лёжа",exerciseId:"barbell_bench",
       rows:[{type:"trial",w:"20",r:"8",e:2,d:true},
         {type:"working",w:"50",r:"8",e:4,d:true},
         {type:"working",w:"50",r:"8",e:5,d:true}]},
      {id:"unknown",name:"Неизвестный станок",exerciseId:"unknown_machine",
       rows:[{type:"working",w:"10",r:"10",e:2,d:true}]}
    ]}];
  const snapshot=JSON.stringify(h),s=c.TrainingAudit.summarize(h,now);
  assert.equal(s.sessions,1);
  assert.equal(s.workSets,3);
  assert.equal(s.exercises,1);
  assert.equal(s.items[0].lastWeight,50);
  assert.equal(s.items[0].effort,5);
  assert.equal(s.unknown.length,1);
  assert.equal(s.sourceOnly,false);
  assert.equal(s.stale,false);
  assert.equal(JSON.stringify(h),snapshot);
});

test("an old user-reported seed alone is flagged as stale history, not recent progress",()=>{
  const c=setup(),now=Date.now();
  const s=c.TrainingAudit.summarize([{id:"seeded_push_old",source:"user-supplied-report",
    start:now-45*86400000,end:now-45*86400000+300000,
    exercises:[]}],now);
  assert.equal(s.sourceOnly,true);
  assert.equal(s.stale,true);
  assert.equal(s.sourceSessions,1);
});
