import http.server, socketserver, os, sys
def ensure_sample():
    p=os.path.join(os.path.dirname(os.path.abspath(__file__)),"sample.jpg")
    if not os.path.exists(p):
        from PIL import Image
        Image.frombytes("RGB",(1200,800),os.urandom(1200*800*3)).save(p,quality=85)
ensure_sample()
def blob(n): return os.urandom(n)
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def send(self,body,ct):
        self.send_response(200); self.send_header("Content-Type",ct); self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store"); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        h=self.headers.get("Host","").split(":")[0]; p=self.path.split("?")[0]
        if h=="newssite.com" and p=="/":
            imgs="".join(f'<img src="//cdnhost.com:8000/img{i}.jpg" width="300" height="200" style="display:block;margin:900px 0 0">' for i in range(1,9))
            page=f'''<!doctype html><meta charset=utf-8><title>Heavy News</title>
<link rel=stylesheet href="/style.css">
<style>@font-face{{font-family:X;src:url(//fontsrv.com:8000/f.woff2)}}body{{font-family:X,sans-serif}}</style>
<script src="//trackers-demo.com:8000/analytics.js"></script>
<script src="//adnet.com:8000/adlib.js"></script>
<script src="/app.js"></script>
<h1 id=h>Breaking: pages are heavy</h1><p id=p>Real article text that must survive.</p>
<video src="//cdnhost.com:8000/v.mp4" autoplay muted loop></video>
<iframe src="//adnet.com:8000/frame.html" width=300 height=100></iframe>{imgs}
<button id=b onclick="document.getElementById('p').textContent='clicked'">Click me</button>'''
            return self.send(page.encode(),"text/html")
        if p=="/style.css": return self.send(b"h1{color:#c33}"+b" "*20000,"text/css")
        if p=="/app.js": return self.send(b"document.title='Heavy News (app ran)';"+b"//"+b"x"*60000,"application/javascript")
        if p=="/analytics.js": return self.send(b"window.tracked=1;//"+b"x"*250000,"application/javascript")
        if p=="/adlib.js": return self.send(b"window.ads=1;//"+b"x"*400000,"application/javascript")
        if p.endswith(".jpg"): return self.send(open(os.path.join(os.path.dirname(__file__),"sample.jpg"),"rb").read(),"image/jpeg")
        if p.endswith(".woff2"): return self.send(blob(60000),"font/woff2")
        if p.endswith(".mp4"): return self.send(blob(500000),"video/mp4")
        if p=="/frame.html": return self.send(b"<p>ad</p>"+b" "*50000,"text/html")
        self.send(b"nf","text/plain")
class S(socketserver.ThreadingMixIn,http.server.HTTPServer): daemon_threads=True
S(("127.0.0.1",8000),H).serve_forever()
