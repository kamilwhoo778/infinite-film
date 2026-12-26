export const vertex = `
varying vec2 v;
void main(){
 v=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// Input and output are display-referred (sRGB bytes). Colour is developed in
// linear light through per-channel film curves; grain lives in film coordinates.
export const film = `
varying vec2 v;
uniform sampler2D photo, border;
uniform vec2 ratio, offset, span, cropStart, cropSize, res;
uniform mat3 mixer;
uniform vec3 curve, lift, gain, haloColor, monoMix;
uniform float exposure,sat,satLow,satHigh,greens,skin,blues,halo,grain,grainDensity,chroma,mono;
uniform float vignette,leak,side,burn,spot,salt,strength,jitter,damage;

vec4 samplePhoto(vec2 p){return texture2D(photo,(vec2(p.x,1.-p.y)-cropStart)/cropSize);}
vec3 hash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yxz+33.33);
 return fract((q.xxy+q.yxx)*q.zyx);
}
vec3 noise(vec2 p){
 vec2 a=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y)-.5;
}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 toLinear(vec3 c){return pow(max(c,0.),vec3(2.2));}
vec3 rgb2hsv(vec3 c){
 vec4 K=vec4(0.,-1./3.,2./3.,-1.);
 vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
 vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
 float d=q.x-min(q.w,q.y);
 return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);
}
vec3 hsv2rgb(vec3 c){
 vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);
 return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);
}
float window(float h,float centre,float width){
 float d=abs(fract(h-centre+.5)-.5);
 return 1.-smoothstep(width*.5,width,d);
}
void main(){
 vec2 uv=offset+v*span;
 // Video frames wander a hair in the gate, like film running through a camera.
 if(jitter>0.) uv+=(hash(vec2(jitter,7.3)).xy-.5)*.0009*min(damage,1.5);
 vec2 p=uv-.5;
 float radius=dot(p,p)*2.;
 vec3 raw=samplePhoto(uv).rgb;
 // Lens: a little softness and colour fringing toward the corners only.
 vec2 fringe=p*.004*radius;
 vec3 src=vec3(samplePhoto(uv+fringe).r,raw.g,samplePhoto(uv-fringe).b);
 vec3 nearLight=vec3(0.);
 float glow=0.;
 for(int i=0;i<12;i++){
   float a=float(i)*2.39996;
   vec2 stepUV=vec2(cos(a),sin(a))/ratio;
   vec3 light=samplePhoto(uv+stepUV*(.0015+float(i*i)*.00026)).rgb;
   glow+=smoothstep(.62,.98,lum(light))*(1.15-float(i)*.04);
   if(i<4) nearLight+=light*.25;
 }
 src=mix(src,nearLight,.03+.22*radius*radius);

 // Develop: exposure and dye crosstalk in linear light.
 float meter=exp2(exposure-.7);
 vec3 lin=toLinear(src)*meter;
 lin=max(mixer*lin,0.);
 if(mono>.5) lin=vec3(dot(lin,monoMix));
 // Uneven emulsion: a slow density drift across the frame.
 lin*=1.+.035*noise(uv*ratio*2.6+salt).r;
 if(jitter>0.) lin*=1.+.04*min(damage,1.5)*(hash(vec2(jitter,salt)).x-.5);
 // Film tone: per-channel contrast around mid grey (colour crossover), then a
 // filmic shoulder that never clips and a soft toe that keeps shadow detail.
 // Scene white is scaled to print just under paper white, as a lab scan does.
 vec3 graded=.18*pow(max(lin,1e-6)/.18,curve);
 vec3 white=.18*pow(vec3(meter)/.18,curve);
 vec3 shoulder=(graded*(2.51*graded+.03))/(graded*(2.43*graded+.59)+.14);
 vec3 paper=(white*(2.51*white+.03))/(white*(2.43*white+.59)+.14);
 vec3 dev=pow(clamp(shoulder/paper*.965,0.,1.),vec3(1./2.2));
 vec3 c=lift+(gain-lift)*dev;

 // Colour rendering: saturation by tone, then hue-selective film character.
 float y=lum(c);
 vec3 hsv=rgb2hsv(clamp(c,0.,1.));
 float s=sat*mix(satLow,1.,smoothstep(.0,.35,y))*mix(1.,satHigh,smoothstep(.6,1.,y));
 float g=window(hsv.x,.30,.14);
 hsv.x=fract(hsv.x+greens*.03*g);
 s*=mix(1.,skin,window(hsv.x,.07,.07));
 s*=mix(1.,blues,window(hsv.x,.6,.12));
 hsv.y=clamp(hsv.y*s,0.,1.);
 c=mono>.5?vec3(y):hsv2rgb(hsv);

 // Halation: red light scattered back from the film base around highlights.
 c+=haloColor*halo*1.5*(glow/12.)*(1.-smoothstep(.7,1.,y));
 c*=mix(1.,1.-vignette*1.5,smoothstep(.1,1.05,radius));
 vec2 edge=side<.5?uv:side<1.5?1.-uv:side<2.5?uv.yx:1.-uv.yx;
 float d=edge.x+.012*sin(11.*edge.y+salt);
 float flare=leak*1.3*exp(-max(0.,d)*8.-5.*pow(abs(edge.y-spot),2.));
 float flame=burn*(1.-smoothstep(-.02,.16,d+.049*sin(edge.y*5.2+spot*8.)));
 c+=vec3(1.,.24,.058)*flare+vec3(1.,.37,.13)*flame+vec3(.68,.53,.2)*flame*flame;

 // Grain, sized like real film relative to the frame. Rendered at the output
 // resolution: crisp at full size, and averaged out like a scan when smaller.
 vec2 q=uv*ratio*grainDensity+salt*13.+jitter*7.;
 float cellPx=min(res.x,res.y)/grainDensity;
 vec3 n=noise(q)+noise(q*2.03+17.)*.55+noise(q*.5+41.)*.35;
 n+=(hash(floor(uv*res)+salt)-.5)*.5*smoothstep(1.5,4.,cellPx);
 vec3 grains=mix(vec3(n.g),n,chroma);
 float tone=clamp(lum(c),0.,1.);
 float response=.3+.7*smoothstep(0.,.3,tone)*(1.-smoothstep(.55,1.,tone));
 c+=grain*1.55*clamp(cellPx,0.,1.)*grains*response;

 // Fine emulsion scratches running down the frame.
 for(int i=0;i<3;i++){
   vec3 r=hash(vec2(salt*.71+float(i)*13.1,jitter*.37+float(i)));
   if(r.z>.45) continue;
   float x=r.x+.003*sin(uv.y*7.+r.y*20.);
   float line=1.-smoothstep(0.,.0011,abs(uv.x-x));
   line*=smoothstep(r.y-.4,r.y,uv.y)*(1.-smoothstep(r.y+.3,r.y+.7,uv.y));
   c=mix(c,r.y>.5?vec3(.97,.94,.86):vec3(.08,.06,.05),clamp(line*.28*damage,0.,1.));
 }
 if(mono>.5) c=vec3(lum(c));
 vec4 frame=texture2D(border,uv);
 c=mix(clamp(c,0.,1.),frame.rgb,clamp(frame.a*damage,0.,1.));
 gl_FragColor=vec4(mix(raw,c,strength),1.);
}`;

export const surface = `
varying vec2 v;
uniform sampler2D photo, current, previous, paperMap;
uniform vec4 inset;
uniform float strength,blend,blur,shine,flash,density,strip,drift,gate,travel,time,alive;
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
 if(gate>.5&&abs(v.x+travel-.5)>.5)discard;
 float tick=floor(time*24.);
 // Gate weave: the frame drifts a hair, like film in a projector.
 vec2 weave=alive*vec2(sin(time*1.9)+.4*sin(time*5.3),sin(time*2.7)+.3*sin(time*7.1))*.0011;
 vec2 uv=(v-inset.xy)/inset.zw+weave;
 vec3 c;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){
   c=texture2D(paperMap,v).rgb;
 }else{
 vec3 printColor=texture2D(current,uv).rgb;
 if(blend<1.)printColor=mix(texture2D(previous,uv).rgb,printColor,blend);
 c=mix(texture2D(photo,vec2(uv.x,1.-uv.y)).rgb,printColor,strength);
 float life=alive*strength;
 if(life>0.){
   // Living grain, flicker, dust and a running scratch on top of the print.
   float y=dot(c,vec3(.27,.65,.08));
   float g=rnd(floor(uv*vec2(900.,600.))+tick*.731)-.5;
   c+=life*.05*g*(.4+2.4*y*(1.-y));
   c*=1.+life*.035*(rnd(vec2(tick,3.1))-.5);
   float speck=step(.99965,rnd(floor(uv*vec2(260.,180.))+tick*1.37));
   c=mix(c,rnd(vec2(tick,uv.x))>.5?vec3(.05):vec3(.96,.94,.9),speck*life*.8);
   float on=step(.55,rnd(vec2(floor(time*1.5),9.)));
   float sx=rnd(vec2(floor(time*1.5),2.))+.004*sin(time*31.);
   c=mix(c,vec3(.9,.88,.82),on*life*.3*(1.-smoothstep(0.,.0012,abs(uv.x-sx))));
 }
 if(blur>.0001){
   for(int i=1;i<=4;i++){
    vec2 d=vec2(float(i)*blur,0.);
    c+=mix(texture2D(photo,vec2(uv.x,1.-uv.y)+d).rgb,texture2D(current,uv+d).rgb,strength);
    c+=mix(texture2D(photo,vec2(uv.x,1.-uv.y)-d).rgb,texture2D(current,uv-d).rgb,strength);
   }
   c/=9.;
 }
 }
 if(strip>0. && abs(v.y-.5)>.435){
   vec2 q=vec2(abs(fract(v.x*10.)-.5),abs(abs(v.y-.5)-.467));
   float hole=1.-smoothstep(.015,.018,length(max(q*vec2(.1,1.)-vec2(.012,.002),0.)));
   c=mix(c,mix(vec3(.08,.06,.05),vec3(.94,.91,.85),hole),strip);
 }
 c=mix(vec3(.66)+.24*(c-.5),c,density);
 c=mix(c,vec3(1.,.968,.908),flash);
 float light=1.-smoothstep(0.,.42,abs(v.x+v.y*.31-drift));
 gl_FragColor=vec4(c+(1.-c)*light*shine,1.);
}`;
