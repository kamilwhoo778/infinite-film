export const vertex = `
varying vec2 v;
void main(){
 v=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// Input and output are display-referred (sRGB bytes). Keep grain in film coordinates.
export const film = `
varying vec2 v;
uniform sampler2D photo, border;
uniform vec2 ratio, offset, span;
uniform vec3 shadows, highlights;
uniform float warmth,contrast,saturation,toe,power,grain,size,halo,vignette,leak,side,burn,spot,salt,strength,shoulder,jitter;

uniform vec2 cropStart,cropSize;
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
float lum(vec3 c){return dot(c,vec3(.27,.65,.08));}
void main(){
 vec2 uv=offset+v*span;
 vec3 raw=samplePhoto(uv).rgb;
 vec4 frame=texture2D(border,uv);
 vec2 p=uv-.5;
 float radius=dot(p,p)*2.;
 vec3 nearLight=vec3(0.);
 float glow=0.;
 for(int i=0;i<12;i++){
   float a=float(i)*2.39996;
   vec2 stepUV=vec2(cos(a),sin(a))/ratio;
   vec3 light=samplePhoto(uv+stepUV*(.0012+float(i*i)*.00014)).rgb;
   glow+=smoothstep(.72,.99,lum(light));
   if(i<4) nearLight+=light*.25;
 }
 vec3 c=mix(raw,nearLight,.035+.28*radius*radius);
 float y=lum(c);
 // Film holds colour in the shadows and mids, and bleaches it in the highlights.
 float sat=saturation*(1.+.18*(1.-y))*(1.-.32*smoothstep(.62,1.,y));
 c=mix(vec3(y),c,sat);
 c*=vec3(1.+warmth,1.+warmth*.16,1.-warmth);
 c=pow(clamp(c,0.,1.),vec3(power));
 c+=contrast*c*(1.-c)*(2.*c-1.);
 // Soft highlight shoulder instead of a digital clip.
 float knee=1.-.32*shoulder;
 vec3 over=clamp(c-knee,0.,1.-knee);
 c=min(c,vec3(knee))+over-over*over*.2/(1.-knee);
 c=c*(.975-toe)+toe;
 c+=shadows*pow(1.-y,2.)+highlights*y*y;
 c+=vec3(1.,.276,.066)*halo*(glow/12.)*(1.-smoothstep(.65,1.,y));
 c*=1.-vignette*radius;
 vec2 edge=side<.5?uv:side<1.5?1.-uv:side<2.5?uv.yx:1.-uv.yx;
 float d=edge.x+.012*sin(11.*edge.y+salt);
 float flare=leak*exp(-max(0.,d)*9.-5.*pow(abs(edge.y-spot),2.));
 float flame=burn*(1.-smoothstep(-.02,.16,d+.049*sin(edge.y*5.2+spot*8.)));
 c+=vec3(1.,.24,.058)*flare+vec3(1.,.37,.13)*flame+vec3(.68,.53,.2)*flame*flame;
 vec2 coord=uv*ratio*1350./size+salt+jitter;
 vec3 n=noise(coord)+noise(coord*1.87+74.)*.53;
 float density=.23+.77*4.*y*(1.-y);
 c+=grain*density*mix(vec3(n.g),n,.43);
 if(saturation==0.) c=vec3(lum(c));
 c=mix(clamp(c,0.,1.),frame.rgb,frame.a);
 gl_FragColor=vec4(mix(raw,c,strength),1.);
}`;

export const surface = `
varying vec2 v;
uniform sampler2D photo, current, previous, paperMap;
uniform vec4 inset;
uniform float strength,blend,blur,shine,flash,density,strip,drift,gate,travel;
void main(){
 if(gate>.5&&abs(v.x+travel-.5)>.5)discard;
 vec2 uv=(v-inset.xy)/inset.zw;
 vec3 c;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){
   c=texture2D(paperMap,v).rgb;
 }else{
 vec3 printColor=texture2D(current,uv).rgb;
 if(blend<1.)printColor=mix(texture2D(previous,uv).rgb,printColor,blend);
 c=mix(texture2D(photo,vec2(uv.x,1.-uv.y)).rgb,printColor,strength);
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
