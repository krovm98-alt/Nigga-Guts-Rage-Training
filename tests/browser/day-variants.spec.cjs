const {test,expect}=require("@playwright/test");
test.beforeEach(async({context})=>{
  await context.addInitScript(()=>localStorage.setItem("ddx_seed_second_month_v1",'{"version":1}'));
});
test("Monday offers three program variants, loads barbell Custom without touching base Push",async({page})=>{
  await page.goto("index.html");
  await page.getByRole("link",{name:/ГРУДЬ \+ ТРИЦЕПС/}).first().click();
  await expect(page.getByRole("heading",{name:"ГРУДЬ + ТРИЦЕПС"})).toBeVisible();
  await expect(page.locator("a.option")).toHaveCount(3);
  await page.getByRole("link",{name:/Акцент на штангу/}).click();
  await expect(page.locator(".plan-panel")).toContainText("рабочих подходов");
  await expect.poll(()=>page.evaluate(()=>typeof S==="undefined"?null:S.variant)).toBe("push.barbell");
  expect(await page.evaluate(()=>EX.some(e=>e.exerciseId==="barbell_bench"))).toBe(true);
  await page.goto("push.html");
  expect(await page.evaluate(()=>EX.some(e=>e.id==="dbbench"))).toBe(true);
});
test("existing Custom work is not overwritten by selecting another day style",async({page})=>{
  await page.goto("custom.html?variant=push.free");
  await expect.poll(()=>page.evaluate(()=>S.variant)).toBe("push.free");
  await page.evaluate(()=>{const e=EX.find(e=>e.type==="sets");const r=DDXStore.plannedRows(S.ex[e.id])[0];r.w="18";r.manualWeight=true;save();});
  const old=await page.evaluate(()=>JSON.stringify(S.ex));
  await page.goto("custom.html?variant=legs.machine");
  await expect(page.getByText(/Мы не заменили её/)).toBeVisible();
  expect(await page.evaluate(()=>S.variant)).toBe("push.free");
  expect(await page.evaluate(()=>JSON.stringify(S.ex))).toBe(old);
});
test("audit displays locally saved true working weight not trial",async({page})=>{
  await page.goto("index.html");
  await page.evaluate(()=>{
    const t=Date.now();
    localStorage.setItem("ddx_history_v1",JSON.stringify([{
      id:"audit",kind:"push",start:t-600000,end:t-1000,
      exercises:[{id:"dbbench",name:"Жим гантелей лёжа",exerciseId:"db_bench",
        rows:[{type:"trial",w:"12",r:"8",e:2,d:true},
        {type:"working",w:"21",r:"8",e:3,d:true}]}]
    }]));
  });
  await page.reload();
  await page.getByRole("button",{name:/ПОКАЗАТЬ ПОСЛЕДНИЕ ФАКТИЧЕСКИЕ ВЕСА/}).click();
  await expect(page.locator("#auditResult")).toContainText("21 кг × 8");
  await expect(page.locator("#auditResult")).not.toContainText("12 кг × 8");
});
