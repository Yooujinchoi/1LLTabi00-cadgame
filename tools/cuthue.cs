using System; using System.Drawing; using System.Collections.Generic;
public static class CutHue {
  // 배경 = 채도 높은 보라/자주(hue hLo~hHi, sat>=sMin) 또는 아주 어두운 색. 가장자리에서 이어진 것만 지움
  public static string Run(string src, string dst, float hLo, float hHi, float sMin, int darkMax, int size, string preview, string maskPv) {
    var b=new Bitmap(src); int w=b.Width-4,h=b.Height-4; var px=new Color[w,h];
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) px[x,y]=b.GetPixel(x+1,y+1);
    Func<Color,bool> isBg=c=>{ int mx=Math.Max(c.R,Math.Max(c.G,c.B)), mn=Math.Min(c.R,Math.Min(c.G,c.B));
      if(mx<=darkMax) return true; float s=mx==0?0:(mx-mn)/(float)mx; float hu=c.GetHue(); return hu>=hLo&&hu<=hHi&&s>=sMin; };
    var bg=new bool[w,h]; var q=new Queue<int>();
    for(int x=0;x<w;x++){q.Enqueue(x);q.Enqueue((h-1)*w+x);} for(int y=0;y<h;y++){q.Enqueue(y*w);q.Enqueue(y*w+w-1);}
    while(q.Count>0){int i=q.Dequeue(); int x=i%w,y=i/w; if(bg[x,y]||!isBg(px[x,y])) continue; bg[x,y]=true;
      if(x>0)q.Enqueue(i-1); if(x<w-1)q.Enqueue(i+1); if(y>0)q.Enqueue(i-w); if(y<h-1)q.Enqueue(i+w);}
    // 열림(erode->dilate)으로 가는 연기 줄기 제거: fg를 2번 깎고 가장 큰 덩어리 기준으로 다시 2번 키움
    var fg=new bool[w,h]; for(int y=0;y<h;y++) for(int x=0;x<w;x++) fg[x,y]=!bg[x,y];
    Func<bool[,],bool,bool[,]> morph=(m,er)=>{ var r=new bool[w,h]; for(int y=0;y<h;y++) for(int x=0;x<w;x++){ bool v=er; for(int dy=-1;dy<=1;dy++) for(int dx=-1;dx<=1;dx++){int ax=x+dx,ay=y+dy; bool mv=(ax>=0&&ay>=0&&ax<w&&ay<h)&&m[ax,ay]; if(er) v&=mv; else v|=mv;} r[x,y]=v;} return r; };
    var e=morph(morph(morph(fg,true),true),true);
    var lab=new int[w,h]; int best=0,bestN=0,id=0;
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) if(e[x,y]&&lab[x,y]==0){ id++; int n=0; var qq=new Queue<int>(); qq.Enqueue(y*w+x); lab[x,y]=id;
      while(qq.Count>0){int i=qq.Dequeue(); int ix=i%w, iy=i/w; n++; int[] nx={ix-1,ix+1,ix,ix}, ny={iy,iy,iy-1,iy+1};
        for(int k=0;k<4;k++){int ax=nx[k],ay=ny[k]; if(ax>=0&&ay>=0&&ax<w&&ay<h&&e[ax,ay]&&lab[ax,ay]==0){lab[ax,ay]=id;qq.Enqueue(ay*w+ax);}}}
      if(n>bestN){bestN=n;best=id;} }
    var keep=new bool[w,h]; for(int y=0;y<h;y++) for(int x=0;x<w;x++) keep[x,y]=lab[x,y]==best;
    keep=morph(morph(morph(keep,false),false),false);
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) keep[x,y]&=fg[x,y];
    int minX=w,minY=h,maxX=0,maxY=0;
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) if(keep[x,y]){minX=Math.Min(minX,x);minY=Math.Min(minY,y);maxX=Math.Max(maxX,x);maxY=Math.Max(maxY,y);}
    int cw=maxX-minX+1, ch=maxY-minY+1, S=(int)(Math.Max(cw,ch)*1.08);
    var o=new Bitmap(S,S,System.Drawing.Imaging.PixelFormat.Format32bppArgb); int ox=(S-cw)/2, oy=(S-ch)/2;
    var mk=new Bitmap(w,h);
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) mk.SetPixel(x,y, keep[x,y]?px[x,y]:Color.FromArgb(40,220,120));
    mk.Save(maskPv);
    for(int y=0;y<ch;y++) for(int x=0;x<cw;x++){int sx=minX+x, sy=minY+y; if(!keep[sx,sy]) continue;
      int nb=0; for(int dy=-1;dy<=1;dy++) for(int dx=-1;dx<=1;dx++){int ax=sx+dx,ay=sy+dy; if(ax<0||ay<0||ax>=w||ay>=h||!keep[ax,ay]) nb++;}
      o.SetPixel(ox+x,oy+y,Color.FromArgb(nb>0?140:255,px[sx,sy]));}
    var f=new Bitmap(size,size,System.Drawing.Imaging.PixelFormat.Format32bppArgb);
    using(var g=Graphics.FromImage(f)){g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.HighQuality; g.DrawImage(o,new Rectangle(0,0,size,size));}
    f.Save(dst,System.Drawing.Imaging.ImageFormat.Png);
    var pv=new Bitmap(256,256); using(var g=Graphics.FromImage(pv)){g.Clear(Color.FromArgb(150,200,240)); g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(f,0,0,256,256);} pv.Save(preview);
    return "crop "+cw+"x"+ch;
  }
}
