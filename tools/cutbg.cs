using System; using System.Drawing; using System.Collections.Generic;
public static class CutBg {
  // 가장자리에서부터 어두운(밝기 <= thr) 배경을 지우고, 가장 큰 덩어리만 남겨 정사각 png로 저장
  public static string Run(string src, string dst, int thr, int size, string preview) {
    var b=new Bitmap(src); int w=b.Width,h=b.Height; var px=new Color[w,h];
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) px[x,y]=b.GetPixel(x,y);
    Func<Color,int> br=c=>Math.Max(c.R,Math.Max(c.G,c.B));
    var bg=new bool[w,h]; var q=new Queue<int>();
    for(int x=0;x<w;x++){q.Enqueue(x);q.Enqueue((h-1)*w+x);} for(int y=0;y<h;y++){q.Enqueue(y*w);q.Enqueue(y*w+w-1);}
    while(q.Count>0){int i=q.Dequeue(); int x=i%w,y=i/w; if(bg[x,y]||br(px[x,y])>thr) continue; bg[x,y]=true;
      if(x>0)q.Enqueue(i-1); if(x<w-1)q.Enqueue(i+1); if(y>0)q.Enqueue(i-w); if(y<h-1)q.Enqueue(i+w);}
    var lab=new int[w,h]; int best=0,bestN=0,id=0;
    for(int y=0;y<h;y++) for(int x=0;x<w;x++) if(!bg[x,y]&&lab[x,y]==0){ id++; int n=0; var qq=new Queue<int>(); qq.Enqueue(y*w+x); lab[x,y]=id;
      while(qq.Count>0){int i=qq.Dequeue(); int ix=i%w, iy=i/w; n++; int[] nx={ix-1,ix+1,ix,ix}, ny={iy,iy,iy-1,iy+1};
        for(int k=0;k<4;k++){int ax=nx[k],ay=ny[k]; if(ax>=0&&ay>=0&&ax<w&&ay<h&&!bg[ax,ay]&&lab[ax,ay]==0){lab[ax,ay]=id;qq.Enqueue(ay*w+ax);}}}
      if(n>bestN){bestN=n;best=id;} }
    int minX=w,minY=h,maxX=0,maxY=0; var fg=new bool[w,h];
    for(int y=0;y<h;y++) for(int x=0;x<w;x++){ fg[x,y]=lab[x,y]==best; if(fg[x,y]){minX=Math.Min(minX,x);minY=Math.Min(minY,y);maxX=Math.Max(maxX,x);maxY=Math.Max(maxY,y);} }
    int cw=maxX-minX+1, ch=maxY-minY+1, S=(int)(Math.Max(cw,ch)*1.12);
    var o=new Bitmap(S,S,System.Drawing.Imaging.PixelFormat.Format32bppArgb); int ox=(S-cw)/2, oy=(S-ch)/2;
    for(int y=0;y<ch;y++) for(int x=0;x<cw;x++){int sx=minX+x, sy=minY+y; if(!fg[sx,sy]) continue;
      int nb=0; for(int dy=-1;dy<=1;dy++) for(int dx=-1;dx<=1;dx++){int ax=sx+dx,ay=sy+dy; if(ax<0||ay<0||ax>=w||ay>=h||!fg[ax,ay]) nb++;}
      var c=px[sx,sy]; int a=255; if(nb>0) a=Math.Max(70,Math.Min(255,(br(c)-thr)*5+70));
      o.SetPixel(ox+x,oy+y,Color.FromArgb(a,c));}
    var f=new Bitmap(size,size,System.Drawing.Imaging.PixelFormat.Format32bppArgb);
    using(var g=Graphics.FromImage(f)){g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.HighQuality; g.DrawImage(o,new Rectangle(0,0,size,size));}
    f.Save(dst,System.Drawing.Imaging.ImageFormat.Png);
    var pv=new Bitmap(256,256); using(var g=Graphics.FromImage(pv)){g.Clear(Color.FromArgb(60,200,160)); g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(f,0,0,256,256);} pv.Save(preview);
    return "img "+w+"x"+h+" crop "+cw+"x"+ch;
  }
}
