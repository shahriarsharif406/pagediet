import asyncio, json, sys, os, tempfile
from playwright.async_api import async_playwright
EXT=os.path.abspath("../extension")
async def main():
    async with async_playwright() as p:
        ctx=await p.chromium.launch_persistent_context(tempfile.mkdtemp(),headless=False,
            executable_path="/usr/bin/google-chrome",
            args=[f"--disable-extensions-except={EXT}",f"--load-extension={EXT}","--no-sandbox",
                  "--host-resolver-rules=MAP *.com 127.0.0.1","--no-first-run"])
        sw=ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        print("sw:",sw.url)
        page=await ctx.new_page()
        await page.goto("http://newssite.com:8000/"); await page.wait_for_timeout(500)
        tid=await sw.evaluate("chrome.tabs.query({}).then(t=>t.find(x=>x.url.includes('newssite.com')).id)")
        out={}
        for lvl in ["off","light","standard","max"]:
            await sw.evaluate(f"chrome.storage.local.set({{sites:{{'newssite.com':'{lvl}'}}}})")
            await page.goto("http://newssite.com:8000/"); await page.wait_for_timeout(500)
            await page.evaluate("window.scrollTo(0,0)")
            await page.wait_for_timeout(2500)
            st=await sw.evaluate(f"new Promise(r=>chrome.runtime.sendMessage({{type:'get-stats',tabId:{tid}}},r))") if False else None
            # read stats via worker global through message
            r=dict(stats=await sw.evaluate(f"__pd.snapshot({tid})"))
            s=r["stats"]
            title=await page.title(); ptxt=await page.inner_text("#p")
            await page.wait_for_timeout(4500); await page.click("#b"); clicked=await page.inner_text("#p")
            bt={k:round(v["bytes"]/1024) for k,v in s["byType"].items()}; out[lvl]=dict(bytype=bt,kb=round(s["bytes"]/1024),req=s["requests"],blocked=s["blocked"],title=title,text_ok="Real article" in ptxt,click_ok=clicked=="clicked",
                          video_paused=await page.evaluate("document.querySelector('video').paused"))
            if lvl=="max":
                await page.evaluate("window.scrollTo(0,document.body.scrollHeight)"); await page.wait_for_timeout(3000)
                r=dict(stats=await sw.evaluate(f"__pd.snapshot({tid})"))
                out[lvl]["kb_after_scroll"]=round(r["stats"]["bytes"]/1024)
                out[lvl]["dbg"]=await page.evaluate("[...document.images].slice(0,2).map(i=>[i.dataset.pdSeen,i.src.slice(0,20),i.getBoundingClientRect().top|0])"); out[lvl]["sh"]=await page.evaluate("document.body.scrollHeight"); out[lvl]["imgs_loaded"]=await page.evaluate("[...document.images].filter(i=>i.complete&&i.naturalWidth>0).length")
        json.dump(out,open("results.json","w"),indent=1); print(json.dumps({k:(v["kb"],v["bytype"],v["blocked"]) for k,v in out.items()}))
        # A/B measure
        tab=await sw.evaluate("chrome.tabs.query({}).then(t=>t.find(x=>x.url.includes('newssite.com')).id)")
        await sw.evaluate("chrome.storage.local.set({sites:{}})")
        await sw.evaluate("chrome.storage.local.set({settings:{defaultLevel:'standard'}})")
        r=await sw.evaluate(f"__pd.measure({tab})"); print("receipt",r["level"],round(r["before"]["bytes"]/1024),"->",round(r["after"]["bytes"]/1024),"KB; load",r["before"]["timing"],r["after"]["timing"])
        await ctx.close()
asyncio.run(main())
