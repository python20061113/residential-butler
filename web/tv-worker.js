// One decoder per TV. At most one transferable frame awaits the renderer.
let busy=false, latest=null, hidden=false, waiting;
function armWatchdog(){
  if(!waiting)return;
  clearTimeout(waiting.timer);
  if(!hidden)waiting.timer=setTimeout(()=>waiting?.ac.abort(),14000);
}
async function pump(){
  if(busy||!latest)return;
  busy=true;
  const bytes=latest;
  latest=null;
  try {
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'});
    postMessage(bitmap,[bitmap]);
  } catch {
    busy=false;
    if(latest)void pump();
  }
}
onmessage=event=>{
  if(typeof event.data==='object'){
    const wasHidden=hidden;
    hidden=!!event.data.hidden;
    if(wasHidden&&!hidden)latest=null;
    armWatchdog();
  }else if(event.data==='ready'){
    busy=false;
    void pump();
  }else void connect(event.data);
};
  function indexOfBytes(buf, needle, start = 0, end = buf.length) {
    const limit = end - needle.length;
    outer: for (let i = start; i <= limit; i++) {
      for (let j = 0; j < needle.length; j++) {
        if (buf[i + j] !== needle[j]) continue outer;
      }
      return i;
    }
    return -1;
  }
async function connect(id){
  const ac=new AbortController();
    const sep = new TextEncoder().encode('\r\n\r\n');
    const boundary = new TextEncoder().encode('--frame');
      try {
        const res = await fetch(`/api/tv/stream?tv=${id}&t=${Date.now()}`, { signal: ac.signal, cache: 'no-store' });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        let buf = new Uint8Array(256 * 1024);
        let readPos = 0;
        let writePos = 0;
        const decoder = new TextDecoder();
        const ensureCap = needed => {
          const unread = writePos - readPos;
          if (readPos > 0 && (buf.length - writePos) < needed) {
            buf.copyWithin(0, readPos, writePos);
            readPos = 0;
            writePos = unread;
          }
          if ((buf.length - writePos) < needed) {
            let nextLen = buf.length * 2;
            while (nextLen < unread + needed) nextLen *= 2;
            if (nextLen > 8 * 1024 * 1024) {
              readPos = 0;
              writePos = 0;
              return;
            }
            const next = new Uint8Array(nextLen);
            next.set(buf.subarray(readPos, writePos), 0);
            buf = next;
            readPos = 0;
            writePos = unread;
          }
        };

        while (!ac.signal.aborted) {
          waiting={ac};
          armWatchdog();
          const { value, done } = await reader.read();
          clearTimeout(waiting.timer);
          waiting=null;
          if (done) break;
          ensureCap(value.length);
          if (value.length > buf.length - writePos) { readPos = 0; writePos = 0; continue; }
          buf.set(value, writePos);
          writePos += value.length;

          let latestJpeg = null;
          while (readPos < writePos) {
            const bIdx = indexOfBytes(buf, boundary, readPos, writePos);
            if (bIdx < 0) { readPos = Math.max(readPos, writePos - boundary.length); break; }
            const hEnd = indexOfBytes(buf, sep, bIdx, writePos);
            if (hEnd < 0) { readPos = bIdx; break; }
            const headerStr = decoder.decode(buf.subarray(bIdx, hEnd));
            const m = headerStr.match(/Content-Length:\s*(\d+)/i);
            if (!m) { readPos = hEnd + 4; continue; }
            const len = Number(m[1]);
            const bodyStart = hEnd + 4;
            if (writePos - bodyStart < len) { readPos = bIdx; break; }
            latestJpeg = buf.slice(bodyStart, bodyStart + len);
            readPos = bodyStart + len;
          }
          if (readPos >= writePos) { readPos = 0; writePos = 0; }
          if (latestJpeg) {latest=latestJpeg;void pump();}
        }
  }catch{}finally{
    clearTimeout(waiting?.timer);
    waiting=null;
    ac.abort();
    setTimeout(()=>connect(id),600);
  }
}
