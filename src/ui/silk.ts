import { hexRgb } from '../engine/edit'

/** Tấm lụa: trường độ cao của các nếp gấp, chiếu sáng như satin. Đổi màu thì thuốc nhuộm loang ra từ chỗ vừa chạm. */
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`
const FS = `#version 300 es
precision highp float;
uniform vec2 size,origin;uniform float time,spread;uniform vec3 from,to;out vec4 o;
float folds(vec2 p,float t){
  float c=cos(.58),s=sin(.58);p=mat2(c,-s,s,c)*p;
  /* Nếp chụm lại rồi xoè ra dọc theo thớ vải */
  float pinch=1.+.55*sin(p.y*.8-.6+t*.35);
  vec2 q=vec2(p.x*pinch,p.y)+vec2(.36*sin(p.y*1.25+t)+.12*sin(p.y*2.9-t*.8+p.x*1.2),.2*sin(p.x*1.6-t*.6));
  float a=sin(q.x*2.3+1.1*sin(q.y*.9+t*.7));
  float b=sin(q.x*5.9-q.y*.9+a*1.5+t*.4);
  float d=sin(q.x*13.-q.y*1.9+b*1.6-t*.3);
  float f=sin(q.x*27.+q.y*3.1+d*1.2+a*2.);
  float w=.5+.5*sin(q.y*1.7+q.x*.9-t*.5);
  return a*.3+b*.125+d*.034*w+f*.0065*w;
}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
/* Mọi sắc, kể cả đen tuyền, được pha loãng về cùng độ sáng để chữ sẫm luôn đọc rõ */
vec3 dye(vec3 c){c=lin(c)+.012;c/=max(c.r,max(c.g,c.b));c=mix(vec3(1),c,.36);return min(c*(.69/lum(c)),1.);}
void main(){
  vec2 uv=gl_FragCoord.xy/size.y,p=uv*1.55;float e=.006,t=time*.11;
  float h=folds(p,t),hx=folds(p+vec2(e,0),t),hy=folds(p+vec2(0,e),t);
  vec3 n=normalize(vec3((h-hx)/e*.62,(h-hy)/e*.62,1.));
  vec3 L=normalize(vec3(-.45,.62,.62)),V=vec3(0,0,1),H=normalize(L+V);
  float dif=max(dot(n,L),0.),wrap=dif*.75+.25*(n.z);
  /* Satin bóng dọc theo sợi: lấy phần lệch theo một trục */
  vec3 T=normalize(vec3(.836,.548,0)-n*dot(n,vec3(.836,.548,0)));
  float th=dot(T,H),k=max(1.-th*th,0.),sheen=pow(k,42.)*smoothstep(.15,.95,dif),glow=pow(k,7.)*dif,rim=pow(1.-n.z,2.4);
  float d=distance(uv,origin*vec2(size.x/size.y,1.))+h*.09,R=spread*(length(vec2(size.x/size.y,1.))+.5);
  vec3 base=mix(dye(from),dye(to),smoothstep(R,R-.45,d));
  float ao=smoothstep(-.5,.42,h);
  /* Chỗ khuất sáng thì màu đậm lại chứ không xám đi, như lụa thật */
  float lit=clamp(.12+1.05*wrap*mix(.62,1.,ao),0.,1.1);
  vec3 c=pow(base,vec3(1.+1.1*(1.-lit)))*(.68+.36*lit);
  c=mix(c,vec3(1),clamp(sheen*.5+glow*.16+rim*.05*ao,0.,.72));
  c*=1.+.035*sin(gl_FragCoord.x*1.7+gl_FragCoord.y*1.1)*sin(gl_FragCoord.y*1.9);
  float l=lum(c);c*=max(l,.36)/max(l,1e-4);c=min(c,1.);
  o=vec4(pow(c,vec3(1./2.2))+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5)/255.,1);
}`

export interface Silk { dye(hex: string): void; set(spread: number, x: number, y: number): void; draw(): void; destroy(): void }
export function createSilk(canvas: HTMLCanvasElement, hex: string, still: boolean): Silk | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) return null
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (import.meta.env.DEV && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); gl.attachShader(p, s) }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null
  gl.bindVertexArray(gl.createVertexArray()); gl.useProgram(p)
  const u = Object.fromEntries(['size', 'origin', 'time', 'spread', 'from', 'to'].map(k => [k, gl.getUniformLocation(p, k)]))
  let from = hexRgb(hex), to = from, spread = 1, ox = .7, oy = .5, raf = 0, last = 0, clock = 14, seen = true
  const draw = () => {
    if (gl.isContextLost()) return
    gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(u.size, canvas.width, canvas.height); gl.uniform2f(u.origin, ox, oy); gl.uniform1f(u.time, clock); gl.uniform1f(u.spread, spread); gl.uniform3fv(u.from, from); gl.uniform3fv(u.to, to); gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  // Nửa độ phân giải, khoảng 30 khung hình mỗi giây: lụa vốn mềm nên mắt không thấy khác, máy yếu vẫn nhẹ
  const loop = (now: number) => { raf = requestAnimationFrame(loop); if (now - last < 31) return; clock += Math.min(.1, (now - last) / 1000); last = now; draw() }
  const run = () => { cancelAnimationFrame(raf); if (!still && seen && !document.hidden) raf = requestAnimationFrame(loop) }
  const size = new ResizeObserver(([e]) => { const k = Math.min(1, 900 / Math.max(e.contentRect.width, e.contentRect.height)); canvas.width = Math.max(1, e.contentRect.width * k); canvas.height = Math.max(1, e.contentRect.height * k); draw() })
  const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run() })
  size.observe(canvas); view.observe(canvas); document.addEventListener('visibilitychange', run); run()
  return {
    dye(hex) { const k = Math.min(1, spread * 1.6); from = from.map((x, i) => x + (to[i] - x) * k) as typeof from; to = hexRgb(hex); spread = 0 },
    set(s, x, y) { spread = s; ox = x; oy = y }, draw,
    destroy() { cancelAnimationFrame(raf); size.disconnect(); view.disconnect(); document.removeEventListener('visibilitychange', run); gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
