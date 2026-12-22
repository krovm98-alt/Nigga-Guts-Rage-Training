const {test,expect}=require("@playwright/test");
test.beforeEach(async({context})=>{
  await context.addInitScript(()=>localStorage.setItem("ddx_seed_second_month_v1",'{"version":1}'));
});
test("backup can be selected as text without browser download, and leaves history untouched",async({page})=>{
  await page.goto("index.html");
  await page.evaluate(()=>{
    const now=Date.now();
    localStorage.setItem("ddx_history_v1",JSON.stringify([{
      id:"backup-test",kind:"custom",start:now-600000,end:now-1000,
      exercises:[],report:""}
    ]));
  });
  const before=await page.evaluate(()=>localStorage.getItem("ddx_history_v1"));
  await page.locator("#manualBackup summary").click();
  const field=page.getByLabel("Резервная копия JSON");
  await expect(field).toBeVisible();
  await expect(field).toHaveValue(/ddx-training-backup/);
  const payload=await field.inputValue();
  const parsed=JSON.parse(payload);
  expect(parsed.format).toBe("ddx-training-backup");
  expect(JSON.parse(parsed.storage.ddx_history_v1)).toHaveLength(1);
  await page.getByRole("button",{name:"ВЫДЕЛИТЬ ВЕСЬ JSON"}).click();
  expect(await page.evaluate(()=>document.querySelector("#backupText").selectionEnd)).toBe(payload.length);
  expect(await page.evaluate(()=>localStorage.getItem("ddx_history_v1"))).toBe(before);
});
test("Android share path gets a complete JSON file when share API is supported",async({page})=>{
  await page.goto("index.html");
  await page.evaluate(()=>{
    window.__shared=null;
    Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>true});
    Object.defineProperty(navigator,"share",{configurable:true,value:async args=>{
      window.__shared={name:args.files[0].name,content:await args.files[0].text()};
    }});
  });
  await page.getByRole("button",{name:"ПОДЕЛИТЬСЯ JSON"}).click();
  await expect.poll(()=>page.evaluate(()=>window.__shared?.name||"")).toMatch(/training-backup-.*\.json/);
  const source=await page.evaluate(()=>window.__shared.content);
  expect(JSON.parse(source).format).toBe("ddx-training-backup");
});
