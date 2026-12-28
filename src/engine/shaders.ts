export const VS = `#version 300 es
out vec2 uv;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0,1); }`

const H = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
in vec2 uv; out vec4 o;
float luma(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
float sat1(float x){ return clamp(x,0.,1.); }
float rnd(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
`

export const WARP = H + `
uniform sampler2D src, disp;
void main(){ o=vec4(texture(src, uv+texture(disp,uv).xy).rgb,1.); }`

/** Guided filter trên GPU: làm phẳng da theo độ biến thiên cục bộ. Khác bilateral, mép bóng đổ không bị bậc thang. */
export const GF_SQ = H + `
uniform sampler2D src;
void main(){ vec3 c=texture(src,uv).rgb; float l=luma(c); o=vec4(c,l*l); }`
export const GF_AB = H + `
uniform sampler2D src; uniform float eps;
void main(){ vec4 m=texture(src,uv); float l=luma(m.rgb), v=max(m.a-l*l,0.), a=v/(v+eps); o=vec4(m.rgb*(1.-a),a); }`
export const GF_OUT = H + `
uniform sampler2D src, ab;
void main(){ vec4 k=texture(ab,uv); o=vec4(texture(src,uv).rgb*k.a+k.rgb,1.); }`

export const GAUSS = H + `
uniform sampler2D src; uniform vec2 dir;
void main(){ vec4 s=texture(src,uv); float w=1.;
  for(int i=1;i<=9;i++){ float g=exp(-float(i*i)/32.); s+=g*(texture(src,uv+dir*float(i))+texture(src,uv-dir*float(i))); w+=2.*g; }
  o=s/w; }`

export const BEAUTY = H + `
uniform sampler2D src, disp, smoothT, fineT, seg, m1, m2, m3, m4;
uniform float usePick, hasSeg, hasFace, lipLuma, hairLuma, clothLuma;
uniform vec3 avgSkin, cLip, cBlush, cShadow, cLens, cHair, cCloth, cTone, clothPick;
uniform float smooth_, pores, acne, even, whiten, rosy, shine, tone, darkCircle, eyeBright, eyeDetail, teeth;
uniform float lip, lipGloss, blush, shadowEye, liner, brow, contour, highlight, lens, hair, cloth;
vec3 relight(vec3 c, float l, float n){ return mix(c*(n/max(l,.004)), c+(n-l), .35); }
void main(){
  vec3 c=texture(src,uv).rgb; vec2 q=uv+texture(disp,uv).xy;
  vec3 A=texture(m1,q).rgb, B=texture(m2,q).rgb, C=texture(m3,q).rgb, D=texture(m4,q).rgb;
  vec4 sg=texture(seg,q);
  float feature=(1.-sat1(A.g*1.2))*(1.-sat1(B.r*1.15))*(1.-.85*D.b)*(1.-A.b);
  float skin=mix(A.r, max(sg.g, A.r*sg.r*.0), hasSeg)*feature;
  vec3 s=texture(smoothT,uv).rgb, f=texture(fineT,uv).rgb, fine=c-f;

  // Tách tần số: s = khối sáng tối của da, fine = lỗ chân lông. Phần giữa (mụn, sần) bị loại.
  // Kẹp chi tiết vào khoảng còn lại giữa s và da gốc: nếp nhăn mà s đã giữ không bị cộng tối hai lần.
  vec3 rest=c-s, kept=clamp(fine, min(rest,0.), max(rest,0.));
  c=mix(c, s+kept*mix(.25,1.,pores), skin*smooth_);
  c+=max(s-c, 0.)*skin*acne;

  float l=luma(c); float avgL=max(luma(avgSkin),.05);
  vec3 target=avgSkin*(l/avgL);
  c=mix(c, target+(c-target)*.35, skin*even*.75);
  l=luma(c);
  float tl=luma(cTone), goal=mix(avgL,tl,tl>avgL?.45:.7); // đi một phần tới tông đích để không cháy sáng
  vec3 tt=cTone/tl*goal*pow(max(l/avgL,0.),.8); tt=mix(tt, 1.-exp(-tt*1.35)*.95, smoothstep(.62,1.1,luma(tt)));
  c=mix(c, mix(c-l+luma(tt), tt, .62), skin*tone);
  l=luma(c);
  float wl=log(1.+l*5.)/log(6.);
  vec3 wc=relight(c,l,mix(l,wl,.62)); wc=mix(wc, vec3(luma(wc)), .13); wc.b+=.004;
  c=mix(c, wc, skin*whiten);
  c+=vec3(.075,-.012,.022)*skin*rosy*smoothstep(.1,.5,l);
  l=luma(c);
  float hot=smoothstep(avgL*1.12, min(1.,avgL*1.12+.32), l)*skin;
  c=mix(c, relight(c,l,mix(l,avgL*1.14,.6))+(avgSkin-avgL)*.18, hot*shine);

  // Quầng thâm: chỉ kéo sáng chỗ tối hơn da trung bình
  l=luma(c); float need=sat1((avgL*1.02-l)/max(avgL,.1)*2.2);
  vec3 lift=mix(relight(c,l,mix(l,avgL,.6)), avgSkin*(mix(l,avgL,.6)/avgL), .4);
  c=mix(c, lift, B.b*need*darkCircle*feature);

  // Mắt
  float iris=B.g, white=B.r*(1.-iris); l=luma(c);
  vec3 ew=mix(c,vec3(l),.55); ew=ew+(1.-ew)*ew*.55;
  c=mix(c, ew, white*eyeBright*smoothstep(.12,.35,l));
  c=mix(c, c+(1.-c)*c*.75, iris*eyeBright*.8);
  c+=fine*sat1(B.r+D.g)*eyeDetail*1.8 + (c-s)*iris*eyeDetail*.35;
  l=luma(c);
  vec3 lc=cLens*(.12+l*1.9); lc=lc+(1.-lc)*smoothstep(.55,.9,l);
  c=mix(c, lc, iris*lens*smoothstep(.05,.2,l)*.85);

  // Răng: chỉ vùng sáng, ít bão hoà trong khoang miệng
  l=luma(c); float mx=max(c.r,max(c.g,c.b)), st=(mx-min(c.r,min(c.g,c.b)))/max(mx,.01);
  float tooth=A.b*smoothstep(.22,.42,l)*(1.-smoothstep(.38,.62,st));
  vec3 tw=mix(c,vec3(l)*vec3(1.,.995,.975),.7); tw+=(1.-tw)*tw*.4;
  c=mix(c,tw,tooth*teeth);

  // Trang điểm: giữ sáng tối gốc của da để màu ăn vào da
  l=luma(c);
  c=mix(c, c*mix(vec3(1.),avgSkin*vec3(.80,.70,.64)/max(avgL,.2)*.95,.85), C.g*contour*.75*(1.-A.g)*mix(1.,sg.g,hasSeg));
  c+=(1.-c)*C.b*highlight*.42*smoothstep(.15,.6,l)*vec3(1.,.96,.9)*mix(1.,sg.g,hasSeg);
  l=luma(c);
  c=mix(c, c*mix(vec3(1.),cBlush/max(luma(cBlush),.2),.6)*.985, C.r*blush*.75*skin);
  vec3 es=cShadow*(l/avgL)*1.0;
  c=mix(c, mix(c*mix(vec3(1.),cShadow,.7), es, .45), D.r*shadowEye*.8*(1.-B.r));
  c=mix(c, c*.12, D.g*liner*.92);
  l=luma(c); c=mix(c, c*vec3(.5,.45,.43), D.b*brow*.8*(1.-smoothstep(avgL*.7,avgL*1.15,l)*.75));
  l=luma(c);
  float sh=pow(l/max(lipLuma,.08),.85);
  float amb=mix(.5,1.,smoothstep(.2,.72,avgL)); // son tối theo ánh sáng của cảnh
  vec3 lp=cLip*sh*amb; lp+=(1.-lp)*max(sh-1.35,0.)*.35;
  c=mix(c, lp, A.g*lip*.9);
  float gl=smoothstep(1.12,1.7,luma(s+fine*1.5)/max(lipLuma,.08));
  c+=(1.-c)*gl*A.g*lipGloss*.55*step(.001,lip);

  // Tóc
  l=luma(c); float hl=luma(cHair);
  float hx=l/max(hairLuma,.1); vec3 hc=cHair*(1.12*hx/(hx+.95)+.04); hc=mix(hc, hc+(l-hairLuma)*.35, .6);
  c=mix(c, hc, smoothstep(.3,.88,sg.b)*hair*.85*(1.-A.r*(1.-sg.b))*smoothstep(0.,.05,l+hl*.1));
  // Quần áo: đổi màu, giữ nếp vải bằng tỉ lệ sáng tối so với trung bình của vải
  // Chỉ một món: giữ các điểm cùng sắc vải với chỗ đã chạm, cho phép sáng tối khác nhau theo nếp
  vec3 c0=mix(texture(src,uv).rgb, texture(smoothT,uv).rgb, .5); float l0=luma(c0), lp0=luma(clothPick);
  float far=distance((c0-l0)/(l0+.12),(clothPick-lp0)/(lp0+.12))+abs(log((l0+.06)/(lp0+.06)))*.13, same=1.-smoothstep(.34,.62,far);
  l=luma(c); float kx=l/max(clothLuma,.09);
  vec3 kc=cCloth*(1.95*kx/(kx+.95)); kc=mix(kc, kc+(1.-kc)*.5, smoothstep(1.8,3.6,kx)*.5);
  c=mix(c, kc, smoothstep(.35,.8,sg.a)*cloth*.95*mix(1.,same,usePick));
  o=vec4(clamp(c,0.,1.),1.);
}`

/** Chuẩn bị nền: loại người ra trước khi nhoè để màu áo, tóc không loang. */
export const BG_PRE = H + `
uniform sampler2D src, seg, disp;
void main(){ float a=1.-smoothstep(.02,.5,texture(seg,uv+texture(disp,uv).xy).r); vec3 c=texture(src,uv).rgb; c*=c; o=vec4(c*a,a+1e-4); }`

export const BOKEH = H + `
uniform sampler2D src; uniform vec2 rad;
void main(){ vec4 s=vec4(0); float tw=0.;
  for(int i=0;i<72;i++){ float r=sqrt((float(i)+.5)/72.), a=float(i)*2.39996323;
    vec4 t=texture(src,uv+rad*r*vec2(cos(a),sin(a))); float w=1.+4.*pow(luma(t.rgb/max(t.a,1e-3)),3.); s+=t*w; tw+=w; }
  o=s/tw; }`

/** Màu của chính người, chỉ lấy phần chắc chắn là người: dùng để tẩy màu nền cũ ám vào viền tóc. */
export const FG_PRE = H + `
uniform sampler2D src, seg, disp;
void main(){ float m=smoothstep(.8,.99,texture(seg,uv+texture(disp,uv).xy).r); o=vec4(texture(src,uv).rgb*m,m); }`
export const BG = H + `
uniform sampler2D src, seg, disp, blurT, img, fgT; uniform float mode, blur, dim, feather, imgAspect, aspect; uniform vec3 a, b;
void main(){
  vec3 c=texture(src,uv).rgb; float m=texture(seg,uv+texture(disp,uv).xy).r;
  vec4 fg=texture(fgT,uv); if(mode>.5) c=mix(c,fg.rgb/max(fg.a,1e-3),(1.-smoothstep(.7,.98,m))*smoothstep(.004,.05,fg.a));
  float e=mix(.18,.42,feather); m=smoothstep(.5-e,.5+e,m);
  vec4 bl=texture(blurT,uv); vec3 bg=mix(c, sqrt(max(bl.rgb/max(bl.a,1e-3),0.)), smoothstep(0.,.12,blur));
  float alpha=1.;
  if(mode>2.5){ vec2 p=uv-.5; if(imgAspect>aspect) p.x*=aspect/imgAspect; else p.y*=imgAspect/aspect; bg=texture(img,p+.5).rgb; }
  else if(mode>1.5) bg=mix(a,b,uv.y);
  else if(mode>.5) alpha=m;
  bg*=1.-dim*.85;
  o=mode>.5&&mode<1.5 ? vec4(c,alpha) : vec4(mix(bg,c,m),1.);
}`

export const COLOR = H + `
uniform sampler2D src, blurT, curve; uniform sampler3D lut; uniform vec2 px;
uniform float exposure, contrast, highlights, shadows, whites, blacks, temp, tint, vibrance, saturation, clarity, texture_, dehaze, sharpen, denoise, look;
uniform vec3 hsl[8]; uniform float useHsl; uniform vec3 gS, gM, gH;
vec3 pre(vec3 c){
  c=pow(max(c,0.),vec3(2.2));
  c*=vec3(1.+temp*.42+tint*.12, 1.-tint*.2, 1.-temp*.45+tint*.12)*exp2(exposure*2.);
  c=mix(c, 1.-exp(-c*1.02), smoothstep(.55,1.4,max(c.r,max(c.g,c.b))));
  return pow(c,vec3(1./2.2));
}
vec3 toHsl(vec3 c){ float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), d=mx-mn, l=(mx+mn)*.5;
  if(d<1e-5) return vec3(0.,0.,l); float s=d/max(1e-5,1.-abs(2.*l-1.));
  float h= mx==c.r ? mod((c.g-c.b)/d+6.,6.) : mx==c.g ? (c.b-c.r)/d+2. : (c.r-c.g)/d+4.; return vec3(h*60.,s,l); }
vec3 toRgb(vec3 h){ vec3 k=mod(vec3(0.,8.,4.)+h.x/30.,12.); return h.z-h.y*min(h.z,1.-h.z)*clamp(min(k-3.,9.-k),-1.,1.); }
const float HC[9]=float[9](0.,30.,60.,120.,180.,220.,270.,320.,360.);
void main(){
  vec4 t=texture(src,uv); vec3 c=t.rgb;
  if(denoise>.001){ vec3 s=c; float w=1.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ if(x==0&&y==0)continue;
      vec3 n=texture(src,uv+px*vec2(x,y)*1.4).rgb, d=n-c; float g=exp(-float(x*x+y*y)/5.-dot(d,d)*mix(900.,90.,denoise)); s+=n*g; w+=g; } c=mix(c,s/w,sat1(denoise*1.6)); }
  if(sharpen>.001||abs(texture_)>.001){
    vec3 n=(texture(src,uv+vec2(px.x,0)).rgb+texture(src,uv-vec2(px.x,0)).rgb+texture(src,uv+vec2(0,px.y)).rgb+texture(src,uv-vec2(0,px.y)).rgb)*.25;
    vec3 n2=(texture(src,uv+px*2.5).rgb+texture(src,uv-px*2.5).rgb+texture(src,uv+px*vec2(2.5,-2.5)).rgb+texture(src,uv-px*vec2(2.5,-2.5)).rgb)*.25;
    float d1=luma(t.rgb-n), d2=luma(t.rgb-n2);
    c+=clamp(d1*sharpen*2.4,-.14,.14)+clamp(d2*texture_*.95,-.14,.14); }
  c=pre(c); float lb=luma(pre(texture(blurT,uv).rgb));
  float l=luma(c), la=mix(l,lb,.65);
  float sw=(1.-smoothstep(0.,.62,la)), hw=smoothstep(.38,1.,la);
  c*=1.+shadows*sw*(shadows>0.?.95:.65);
  c= highlights<0. ? c*(1.+highlights*hw*.42) : c+(1.-c)*c*highlights*hw*.9;
  float bp=-blacks*.11, wp=1.-whites*.2; c=(c-bp)/(wp-bp);
  if(blacks>0.) c=max(c,0.);
  if(dehaze!=0.){ float k=dehaze*.24; c=(c-k*.8)/(1.-k); float g=luma(c); c=mix(vec3(g),c,1.+dehaze*.28); c*=1.+max(dehaze,0.)*.1; }
  l=luma(c); c+=(l-luma(vec3(lb)))*clarity*.62*(1.-abs(2.*sat1(l)-1.)*.6);
  c=clamp(c,0.,1.);
  c= contrast>=0. ? mix(c, c*c*(3.-2.*c), contrast*.95) : mix(c, vec3(.5)+(c-.5)*.45, -contrast);
  vec3 u=c*(255./256.)+.5/256.; c=vec3(texture(curve,vec2(u.r,.5)).r,texture(curve,vec2(u.g,.5)).g,texture(curve,vec2(u.b,.5)).b);
  if(useHsl>.5){ vec3 h=toHsl(clamp(c,0.,1.)), adj=vec3(0.);
    for(int i=0;i<8;i++) if(h.x>=HC[i]&&h.x<HC[i+1]){ float f=smoothstep(0.,1.,(h.x-HC[i])/(HC[i+1]-HC[i])); adj=mix(hsl[i],hsl[(i+1)%8],f); }
    float w=smoothstep(.04,.34,h.y);
    h.x=mod(h.x+adj.x*32.*w+360.,360.); h.y=sat1(h.y*(1.+adj.y*w)); h.z=sat1(h.z+adj.z*.28*w*h.y*(1.-abs(2.*h.z-1.)*.5)); c=toRgb(h); }
  l=luma(c);
  c+=gS*(1.-smoothstep(0.,.55,l))*.32+gM*smoothstep(0.,.45,l)*(1.-smoothstep(.55,1.,l))*.26+gH*smoothstep(.45,1.,l)*.3;
  l=luma(c); float sp=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
  float skinHue=smoothstep(.0,.1,c.r-c.g)*smoothstep(.0,.05,c.g-c.b);
  c=l+(c-l)*(1.+saturation)*(1.+vibrance*(1.-sat1(sp*1.3))*(1.-.5*skinHue*step(0.,vibrance)));
  c=clamp(c,0.,1.); c=mix(c, texture(lut,c*(32./33.)+.5/33.).rgb, look);
  c+=(rnd(gl_FragCoord.xy)-.5)/255.;
  o=vec4(clamp(c,0.,1.),t.a);
}`

export const FINAL = H + `
uniform sampler2D src, blurT; uniform vec2 frame, outSize; uniform vec4 rect, crop; uniform vec3 frameColor;
uniform float rot, angle, scale, corner, glow, grain, vignette, leak, aberration, grainScale; uniform vec2 flip, pers;
vec2 toSrc(vec2 p){
  p=(crop.xy+p*crop.zw)*2.-1.; p/=1.+abs(pers.x)+abs(pers.y)+pers.y*p.y+pers.x*p.x;
  vec2 q=p*frame/scale; float a=-angle; q=vec2(q.x*cos(a)-q.y*sin(a), q.x*sin(a)+q.y*cos(a))/frame;
  for(int i=0;i<int(rot+.5);i++) q=vec2(q.y,-q.x);
  return q*flip*.5+.5; }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y); }
void main(){
  vec2 v=vec2(uv.x,1.-uv.y), p=(v*outSize-rect.xy)/rect.zw;
  vec2 s=toSrc(p); vec4 t=texture(src,s); vec3 c=t.rgb;
  if(aberration>.001){ vec2 d=(p-.5)*aberration*.022; c.r=texture(src,toSrc(p+d)).r; c.b=texture(src,toSrc(p-d)).b; }
  if(glow>.001){ vec3 b=texture(blurT,s).rgb; vec3 g=b*smoothstep(.25,.95,luma(b))*glow; c=1.-(1.-c)*(1.-g*.72); c=mix(c,mix(c,b,.35),glow*.45); }
  if(leak>.001){ float n=noise(p*vec2(1.6,2.2)+3.), e=smoothstep(.62,0.,p.x+n*.28)+.5*smoothstep(.8,1.2,p.x+(1.-p.y)*.25+n*.1);
    vec3 L=mix(vec3(1.,.28,.08),vec3(1.,.68,.25),n)*e*leak*.75; c=1.-(1.-c)*(1.-L); }
  vec2 d=(p-.5)*vec2(rect.z/rect.w>1.?1.:rect.z/rect.w*.35+.65,1.); float vg=smoothstep(.28,.86,length(d)*1.18);
  c= vignette>0. ? c*(1.-vg*vignette*.85) : c+(1.-c)*vg*-vignette*.8;
  if(grain>.001){ vec2 g=p*rect.zw/grainScale; float n=(noise(g)+noise(g*1.9+17.)*.6-.8); float l=luma(c); c+=n*grain*.34*(1.-abs(l*2.-1.)*.65); }
  float a=t.a; vec2 h=rect.zw*.5, r=abs((p-.5)*rect.zw)-h+corner; float sd=length(max(r,0.))+min(max(r.x,r.y),0.)-corner;
  float inside=1.-smoothstep(-.7,.7,sd); if(corner<.5) inside=step(0.,p.x)*step(p.x,1.)*step(0.,p.y)*step(p.y,1.);
  bool framed=rect.x>.5; vec4 f=framed?vec4(frameColor,1.):vec4(0.);
  c=clamp(c,0.,1.);
  o=mix(f, vec4(c*a,a), inside);
}`
