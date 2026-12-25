"""Small, bounded HTTPS GET reader; no cookies, credentials, forms or private IPs."""
import http.client
import ipaddress
import socket
import ssl
import time
from urllib.parse import urlsplit, urljoin
from urllib.robotparser import RobotFileParser

class WebError(Exception): pass

def url_parts(url):
    p = urlsplit(url)
    if p.scheme != "https" or not p.hostname or p.username or p.password or p.port not in (None, 443):
        raise WebError("Only public HTTPS URLs on port 443 are accepted")
    host = p.hostname.encode("idna").decode("ascii").lower()
    if host.endswith(".") or "." not in host:
        raise WebError("Invalid public host")
    return p, host

def domain_family(host):
    return host[4:] if host.startswith("www.") else host

def resolved_public_ip(host):
    records = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ips = sorted({x[4][0] for x in records})
    if not ips or any(not ipaddress.ip_address(x).is_global for x in ips):
        raise WebError("Non-public or unresolved address")
    return ips[0]

class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, host, ip, timeout):
        super().__init__(host, port=443, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip
    def connect(self):
        sock = socket.create_connection((self._ip, 443), self.timeout)
        try: self.sock = self._context.wrap_socket(sock, server_hostname=self.host)
        except BaseException:
            sock.close()
            raise

class PublicWeb:
    def __init__(self, contact, request_budget=100, timeout=20):
        if not isinstance(contact, str) or not contact.strip() or any(c in contact for c in "\r\n") or len(contact)>200:
            raise ValueError("Set a real operator business contact URL or email for live access")
        self.agent = "AIONTradeIntelligence/1.0 ("+contact.strip()+")"
        self.timeout = timeout
        self.budget = request_budget
        self.last = {}
        self.robots = {}

    def get(self, url, *, accept="text/html", limit=350000, family=None):
        for _ in range(4):
            p,host = url_parts(url)
            if family is not None and domain_family(host) != family:
                raise WebError("Cross-domain redirect blocked")
            if self.budget <= 0: raise WebError("Request budget exhausted")
            self.budget -= 1
            delay = 1.1 - (time.monotonic()-self.last.get(host,0))
            if delay>0: time.sleep(delay)
            self.last[host] = time.monotonic()
            conn = None
            try:
                ip = resolved_public_ip(host)
                conn = PinnedHTTPS(host, ip, self.timeout)
                path = p.path or "/"
                if p.query: path += "?"+p.query
                conn.request("GET",path,headers={"User-Agent":self.agent,"Accept":accept,"Accept-Encoding":"identity","Connection":"close"})
                resp = conn.getresponse()
                status = resp.status
                if status in (301,302,303,307,308):
                    loc = resp.getheader("Location")
                    if not loc: raise WebError("Redirect missing Location")
                    url = urljoin(url,loc)
                    continue
                content_type = resp.getheader("Content-Type","")
                if status != 200: return status, url, content_type, b""
                if resp.getheader("Content-Encoding","identity").lower() not in ("identity",""):
                    raise WebError("Unsupported content encoding")
                content = resp.read(limit+1)
                if len(content)>limit: raise WebError("Response size limit exceeded")
                return status,url,content_type,content
            except (OSError, http.client.HTTPException, UnicodeError) as exc:
                raise WebError(f"Network error: {type(exc).__name__}: {exc}") from exc
            finally:
                if conn is not None: conn.close()
        raise WebError("Redirect limit exceeded")

    def page(self, url):
        p,host = url_parts(url)
        origin = "https://"+host
        family = domain_family(host)
        if origin not in self.robots:
            status,final,ctype,body = self.get(origin+"/robots.txt",accept="text/plain",limit=150000,family=family)
            if status == 404:
                self.robots[origin] = None
            elif status == 200 and "text/plain" in ctype.lower():
                robot = RobotFileParser(); robot.parse(body.decode("utf-8",errors="replace").splitlines())
                # This small client refuses sites requesting longer pacing or explicit rate constraints.
                delay = robot.crawl_delay(self.agent) or robot.crawl_delay("*") or 0
                rate = robot.request_rate(self.agent) or robot.request_rate("*")
                if delay>1 or rate:
                    raise WebError("Site specifies extra crawl restrictions; manual review required")
                self.robots[origin]=robot
            else:
                raise WebError(f"robots.txt unavailable or restricted: HTTP {status}")
        robot=self.robots[origin]
        if robot is not None and not robot.can_fetch(self.agent,url):
            raise WebError("robots.txt disallows URL")
        # For site pages, redirects must stay within the exact same origin; do not crawl
        # a redirected host/path without its robots policy. Return redirect as a hold.
        return self._page_no_redirect(url,host)

    def _page_no_redirect(self,url,host):
        # Manually pin a GET and decline redirects (including same host paths)
        # because destination paths may have different robots directives.
        p,_=url_parts(url)
        if self.budget<=0: raise WebError("Request budget exhausted")
        self.budget-=1
        delay=1.1-(time.monotonic()-self.last.get(host,0))
        if delay>0: time.sleep(delay)
        self.last[host]=time.monotonic()
        conn=None
        try:
            conn=PinnedHTTPS(host,resolved_public_ip(host),self.timeout)
            path=(p.path or "/")+("?" + p.query if p.query else "")
            conn.request("GET",path,headers={"User-Agent":self.agent,"Accept":"text/html","Accept-Encoding":"identity","Connection":"close"})
            r=conn.getresponse()
            if r.status !=200: raise WebError(f"Site page HTTP {r.status}; no bypass/redirect")
            if "text/html" not in r.getheader("Content-Type","").lower():
                raise WebError("Not HTML")
            if r.getheader("Content-Encoding","identity").lower() not in ("identity",""):
                raise WebError("Unsupported content encoding")
            data=r.read(500001)
            if len(data)>500000: raise WebError("HTML size limit exceeded")
            return data.decode("utf-8",errors="replace")
        except (OSError,http.client.HTTPException,UnicodeError) as exc:
            raise WebError(f"Page unavailable: {type(exc).__name__}: {exc}") from exc
        finally:
            if conn is not None: conn.close()
