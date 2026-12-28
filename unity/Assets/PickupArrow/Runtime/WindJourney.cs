using System;
using System.IO;
using System.Linq;
using PickupArrow.Core;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

namespace PickupArrow.Runtime
{
    public sealed partial class WindJourney : MonoBehaviour
    {
        WindGameManager manager;
        WindWorld world => manager.World;
        WindSave p => manager.Progress;
        WindCatalog catalog => manager.Catalog;
        string saveFile;
        Text diagnostics;
        RectTransform root, page, parent;
        Canvas canvas;
        Font font;
        Texture2D places, faces, office, hill, stationery;
        AudioSource sound;
        AudioClip good, bad, chime;
        Action back;
        string fault;
        bool ready;
        float scale;
        Rect area;
        static readonly Color Ink = new Color32(39,58,65,255);
        static readonly Color Paper = new Color32(255,248,224,251);
        static readonly Color Leaf = new Color32(32,103,90,255);
        static readonly Color Clay = new Color32(162,74,43,255);
        static readonly Color Sand = new Color32(240,212,161,255);
        static readonly string[] Items = {"순풍","여분의 깃털","바람의 가호","하트 회복"};

        public void Open(AudioClip success, AudioClip blocked, AudioClip tone, string file)
        {
            good = success; bad = blocked; chime = tone;
            sound = gameObject.AddComponent<AudioSource>();
            if (!FindAnyObjectByType<EventSystem>()) new GameObject("Wind input",typeof(EventSystem),typeof(StandaloneInputModule));
            canvas = new GameObject("Wind Journey",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster)).GetComponent<Canvas>();
            canvas.transform.SetParent(transform,false);
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 100;
            root = Box("Safe",canvas.transform,0,0,720,1280);
            font = Resources.Load<Font>("WindHill/KoreanUI");
            places = Resources.Load<Texture2D>("WindHill/V1Places");
            faces = Resources.Load<Texture2D>("WindHill/V1Faces");
            office = Resources.Load<Texture2D>("WindHill/V1Office");
            hill = Resources.Load<Texture2D>("WindHill/FloatingHillBackdrop");
            stationery = Resources.Load<Texture2D>("WindHill/V1Stationery");
            themes=Resources.LoadAll<WindTheme>("WindHill/Themes")
                .Where(t=>t.Usable).OrderBy(t=>t.order).ThenBy(t=>t.name,StringComparer.Ordinal).ToArray();
            Fit();
            manager = WindGameManager.GetOrCreate();
            saveFile = file;
            if (Application.platform == RuntimePlatform.Android && Debug.isDebugBuild && !manager.PresentationChosen)
            {
                ChoosePresentation();
                return;
            }
            Boot();
        }
        void ChoosePresentation()
        {
            Desk(null, "화면 모드 선택");
            Button("실제 모드", 85, 410, 550, 90, () => StartWithPresentation(false));
            Button("개발 모드", 85, 540, 550, 90, () => StartWithPresentation(true), Ink);
        }

        void StartWithPresentation(bool development)
        {
            manager.SelectPresentation(development);
            Boot();
        }

        void Boot()
        {
            try
            {
                manager.Load(saveFile);
                ready = true;
                int start=manager.StudioIndex;
                if(start>=world.Count)
                {
                    guest=Array.FindIndex(world.stories,s=>start>=s.map && start<s.map+s.Length);
                    location=Story.place;
                    State.localMap=start-Story.map;
                    State.step=manager.ThemeStart?0:3;
                    Talk();
                }
                else if(start>=0)
                {
                    p.cleared=start;
                    if(manager.ThemeStart) Read(world.Sent(start),Office);
                    else StartNormal();
                }
                else if (p.normal.stage>=0 && p.normal.Pending) StartNormal();
                else Walk(0);
#if UNITY_EDITOR
                if(manager.StudioFile.Length>0 && ready && fault==null)
                    File.WriteAllText(Path.ChangeExtension(manager.StudioFile,"loaded"),"true");
#endif
            }
            catch (Exception ex) { ready=false; Error(ex,Boot); }
        }
        void Error(Exception ex, Action retry)
        {
            fault = ex.Message;
            Clear(null);
            Card(260,560);
            Label("기록을 확인해 주세요",60,310,600,70,38);
            Label(fault,85,420,550,210,25);
            Button("다시 시도",130,680,460,85,retry);
        }
        bool Save()
        {
            if (!ready) return false;
            try { manager.Save(); return true; }
            catch (Exception ex) { Error(ex,()=>{ if(Save()) Walk(0); }); return false; }
        }
        void OnApplicationPause(bool paused) { if (paused && ready) Save(); }
        void OnApplicationFocus(bool focus)
        {
            if (!focus) gesture?.Cancel();
        }
        void OnApplicationQuit() { if (ready) Save(); }
        void Play(AudioClip clip)
        {
            if (clip && !p.mute) sound.PlayOneShot(clip,.45f);
        }
        void Fit()
        {
            area=Screen.safeArea;
            if (area.width<=0 || area.height<=0) area=new Rect(0,0,Screen.width,Screen.height);
            scale=Mathf.Min(area.width/720,area.height/1280);
            canvas.scaleFactor=scale;
            root.anchoredPosition=new Vector2(area.center.x/scale-360,1280/2f-(Screen.height-area.center.y)/scale);
        }
        void Update()
        {
            if (!root) return;
            if (area!=Screen.safeArea)
            {
                Fit();
                if(walkPage && walkPage==page) ReturnWalk();
            }
            if (Input.GetKeyDown(KeyCode.Escape)) { back?.Invoke(); return; }
            if (playing) BoardInput();
            if (diagnostics && ready)
            {
                string info = $"개발 모드   완료 {p.cleared}/{world.Count}   연승 {p.streak}   재고 {string.Join("/", p.items)}";
                if (playing) info += $"   하트 {round.A.hearts}   제거 {round.A.removed.Count}";
                if (diagnostics.text != info) diagnostics.text = info;
                var overlay = diagnostics.transform.parent;
                if (overlay.GetSiblingIndex() != page.childCount - 1) overlay.SetAsLastSibling();
            }
        }
        RectTransform Box(string name,Transform host,float x,float y,float w,float h)
        {
            var rect = new GameObject(name,typeof(RectTransform)).GetComponent<RectTransform>();
            rect.SetParent(host,false);
            rect.anchorMin=rect.anchorMax=rect.pivot=new Vector2(0,1);
            rect.anchoredPosition=new Vector2(x,-y);
            rect.sizeDelta=new Vector2(w,h);
            return rect;
        }
        Image Fill(float x,float y,float w,float h,Color color)
        {
            var image=Box("Panel",parent,x,y,w,h).gameObject.AddComponent<Image>();
            image.color=color;
            image.raycastTarget=false;
            return image;
        }
        RawImage Art(Texture2D texture,float x,float y,float w,float h,int part=-1)
        {
            var image=Box("Artwork",parent,x,y,w,h).gameObject.AddComponent<RawImage>();
            image.texture=texture;
            image.raycastTarget=false;
            if (part>=0) image.uvRect=new Rect((part%2)*.5f+.003f,(1-part/2)*.5f+.003f,.494f,.494f);
            return image;
        }
        Text Label(string value,float x,float y,float w,float h,int size=30,Color? color=null)
        {
            var text=Box("Caption",parent,x,y,w,h).gameObject.AddComponent<Text>();
            text.font=font;
            text.fontSize=size;
            text.resizeTextForBestFit=true;
            text.resizeTextMinSize=Math.Min(18,size);
            text.resizeTextMaxSize=size;
            text.alignment=TextAnchor.MiddleCenter;
            text.text=value;
            text.color=color??Ink;
            text.raycastTarget=false;
            return text;
        }
        Sprite corners;
        void Round(Image image)
        {
            if (!corners)
            {
                var tile = new Texture2D(48,48,TextureFormat.RGBA32,false);
                for(int y=0;y<48;y++)
                    for(int x=0;x<48;x++)
                    {
                        float edge=23.5f-Vector2.Distance(new Vector2(x,y),new Vector2(23.5f,23.5f));
                        tile.SetPixel(x,y,new Color(1,1,1,Mathf.Clamp01(edge+.5f)));
                    }
                tile.Apply(false,true);
                corners=Sprite.Create(tile,new Rect(0,0,48,48),Vector2.one*.5f,100,0,SpriteMeshType.FullRect,new Vector4(23,23,23,23));
            }
            image.sprite=corners;
            image.type=Image.Type.Sliced;
        }
        void OnDestroy()
        {
            if (corners) { Destroy(corners.texture); Destroy(corners); }
        }
        Button Button(string name,float x,float y,float w,float h,Action action,Color? tint=null,int size=29)
        {
            var color=tint??Leaf;
            var face=Fill(x,y,w,h,color);
            if (w<600 && h<110 && h!=108 && color.a>0)
            {
                Round(face);
                var shadow=face.gameObject.AddComponent<Shadow>();
                shadow.effectDistance=new Vector2(0,-4);
                shadow.effectColor=new Color(0,0,0,.17f);
            }
            var b=Bind(face,name,action);
            Label(name,x+5,y+3,w-10,h-6,size,color==Paper||color==Sand?Ink:Color.white);
            return b;
        }
        Button Bind(Graphic face,string name,Action action)
        {
            face.name=name;
            face.raycastTarget=true;
            var b=face.gameObject.AddComponent<Button>();
            b.targetGraphic=face;
            b.navigation=new Navigation{mode=Navigation.Mode.None};
            var current=page;
            b.onClick.AddListener(()=>{ if (current==page) action(); });
            return b;
        }
        void Clear(Action close)
        {
            if (page) { page.gameObject.SetActive(false); Destroy(page.gameObject); }
            parent=page=Box("Page",root,0,0,720,1280);
            playing=false;
            back=close;
            Fill(-3000,-3000,6720,7280,Ink);
            Fill(0,0,720,1280,Paper);
            diagnostics = null;
            if (manager.DevelopmentMode && ready)
            {
                var content = parent;
                parent = Box("Development diagnostics", page, 0, 0, 720, 30);
                Fill(0, 0, 720, 30, Ink);
                diagnostics = Label("", 8, 0, 704, 30, 20, Color.white);
                parent = content;
            }
        }
        void Card(float y,float h)
        {
            Round(Fill(34,y+7,652,h,new Color(0,0,0,.25f)));
            Round(Fill(34,y,652,h,Paper));
        }
        void Desk(Action close,string title,bool outdoor=false)
        {
            Clear(close);
            if (outdoor) Art(places,-offset[location]*560,0,1280,1280,parts[location]);
            else Art(office,0,0,720,1280);
            Card(125,980);
            Label(title,64,163,592,76,40,Leaf);
            if (close!=null) Button("돌아가기",160,979,400,82,close,Ink);
        }
        RawImage Stationery(float top,float bottom,float x,float y,float w,float h)
        {
            var art=Art(stationery,x,y,w,h);
            art.uvRect=new Rect(0,1-bottom/1536,1,(bottom-top)/1536);
            return art;
        }
        void Header(string place,Action close)
        {
            DrawHeader(CurrentTheme,place,close);
        }
        void DrawHeader(WindTheme theme,string place,Action close)
        {
            int y=close==null?0:31;
            string gold=p.gold+" G";
            if(theme && theme.headerBar)
            {
                Art(theme.headerBar,0,y,720,90).uvRect=theme.headerRegion;
                Label("설정",59,y,63,90,27,theme.textColor);
                Label(place,173,y,158,90,30,theme.textColor);
                Label("상점",432,y,63,90,27,theme.textColor);
                Label(gold,581,y,111,90,28,theme.textColor);
            }
            else
            {
                Round(Fill(6,y+6,708,78,Paper));
                Label("설정",6,y,128,90,27);
                Label(place,138,y,229,90,30);
                Label("상점",372,y,136,90,27);
                Label(gold,513,y,200,90,28);
            }
            if(close==null) return;
            Bind(Fill(6,y,128,90,Color.clear),"설정",()=>Options(close));
            Bind(Fill(372,y,136,90,Color.clear),"상점",()=>Shop(close));
            Bind(Fill(513,y,200,90,Color.clear),gold,()=>Gold(close));
        }
        WindTheme[] themes;
        string themeKey="PickupArrow.Wind.Theme";
        string ThemeKey => manager.DevelopmentMode ? themeKey+".Dev" : themeKey;
        bool Available(WindTheme theme) => !theme.developmentOnly || manager.DevelopmentMode;
        WindTheme CurrentTheme
        {
            get
            {
                string id=PlayerPrefs.GetString(ThemeKey,"Stamp");
                return themes.FirstOrDefault(t=>Available(t) && t.name==id)
                    ?? themes.FirstOrDefault(t=>Available(t) && t.name=="Stamp")
                    ?? themes.FirstOrDefault(Available);
            }
        }
        void ChooseTheme(Action close,int start)
        {
            var choices=themes.Where(Available).ToArray();
            var current=CurrentTheme;
            Desk(()=>Options(close),"테마 선택");
            for(int i=start;i<Math.Min(start+3,choices.Length);i++)
            {
                var theme=choices[i];
                int y=234+(i-start)*204;
                var preview=Box("Preview",parent,108,y,720,206);
                preview.localScale=Vector3.one*.7f;
                parent=preview;
                DrawHeader(theme,"서재",null);
                DrawTabs(theme,2,false);
                parent=page;
                void ApplyTheme()
                {
                    PlayerPrefs.SetString(ThemeKey,theme.name);
                    PlayerPrefs.Save();
                    close();
                }
                Bind(Fill(108,y,504,144,Color.clear),"Preview "+theme.name,ApplyTheme);
                Button(theme.displayName+(theme==current?"   ·   사용 중":""),108,y+144,504,55,ApplyTheme,theme==current?Leaf:Sand,26);
            }
            if(start>0) Button("이전",85,851,178,79,()=>ChooseTheme(close,start-3),Sand);
            if(start+3<choices.Length) Button("다음",457,851,178,79,()=>ChooseTheme(close,start+3),Sand);
            if(choices.Length>3) Label((start/3+1)+" / "+((choices.Length+2)/3),264,851,192,79,27);
        }
        void Tabs(int index) => DrawTabs(CurrentTheme,index,true);

        void DrawTabs(WindTheme theme,int index,bool interactive)
        {
            string[] names={"언덕","집무실","서재"};
            Action[] actions={ ()=>Walk(0), Office, Library };
            int y=interactive?1164:90;
            if(theme) Art(theme.tabBar,0,y,720,116).uvRect=theme.region;
            else Fill(0,y,720,116,Paper);
            for(int i=0;i<3;i++)
            {
                int x=240*i;
                if(interactive) Bind(Fill(x,y,240,116,Color.clear),names[i],actions[i]);
                float labelX=x+(theme?theme.labelOffsets[i]:64);
                Label(names[i],labelX,y+17,112,72,32,theme?theme.textColor:Ink);
                if(i==index) Round(Fill(labelX+10,y+78,92,6,theme?theme.selectionColor:Clay));
            }
        }
        void Message(string title,string text,Action close,int portrait=-1)
        {
            Desk(close,title);
            if (portrait>=0) Art(faces,200,264,320,320,portrait);
            Label(text,85,portrait>=0?600:300,550,portrait>=0?330:570,32);
        }
    }
}
