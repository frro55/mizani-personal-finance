"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Wallet, Layers, Plus, Pencil, Trash2, TrendingUp, TrendingDown, Search, X, Menu, ShieldCheck, CreditCard, ChartNoAxesCombined, LayoutDashboard, ReceiptText, Target, FileUp, LogOut, Settings, ChevronLeft, ChevronRight, RotateCw, Eye, EyeOff, LockKeyhole, Sparkles, ArrowLeftRight, Ellipsis } from "lucide-react";
import { formatSAR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

type Tx = { id: string; title: string; notes: string; category: string; categoryId: string | null; date: string; amount: number; kind: "income" | "expense"; accountId:string };
type TransactionRow = { id: string; type: "income" | "expense"; amount_minor: number | string; occurred_at: string; description: string | null; category_id: string | null; account_id:string; categories: { name: string } | { name: string }[] | null };
type Debt = { id:string; name:string; current_balance_minor:number; installment_minor:number; next_due_date:string|null; debt_type:"fixed"|"variable"; provider:string; monthly_due_day:number|null; total_installments:number|null; expense_category_id:string|null };
type DebtInstallment = { id:string; debt_id:string; installment_number:number; due_date:string; amount_minor:number; paid_at:string|null; payment_note:string };
type VariableRow = {due_date:string;amount:string};
type IncomeSource = {id:string;name:string;category_id:string|null;account_id:string|null;amount_minor:number;starts_on:string;ends_on:string|null;active:boolean;categories:{name:string}|{name:string}[]|null};
function dateKey(date:Date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;}
function riyadhDateKey(value:string|Date){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(value));const part=(type:string)=>parts.find(p=>p.type===type)?.value??"";return `${part("year")}-${part("month")}-${part("day")}`;}
function parseNumeric(value:string|number|null|undefined){if(typeof value==="number")return value;const normalized=String(value??"").replace(/[٠-٩۰-۹]/g,ch=>String("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(ch)%10)).replace(/[٬,]/g,"").replace(/[٫]/g,".").replace(/\s/g,"");return Number(normalized);}
function normalizeDigits(value:string){return value.replace(/[٠-٩۰-۹]/g,ch=>String("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(ch)%10)).replace(/[٬,]/g,"").replace(/[٫]/g,".");}
function displayDate(key:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(key))return key;return "\u2066"+new Date(key+"T12:00:00").toLocaleDateString("en-GB-u-ca-gregory-nu-latn",{day:"numeric",month:"short",year:"numeric"})+"\u2069";}
type DialogState={kind:"confirm"|"text";message:string;value:string;danger:boolean;numeric:boolean;resolve:(v:string|boolean|null)=>void};
function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
const nav = [["نظرة عامة",LayoutDashboard],["الحسابات",Wallet],["العمليات المالية",ReceiptText],["الميزانيات",Target],["الديون والأقساط",CreditCard],["التقارير والتحليلات",ChartNoAxesCombined],["الإعدادات",Settings]] as const;
const tabs = [["نظرة عامة","الرئيسية",LayoutDashboard],["الحسابات","الحسابات",Wallet],["العمليات المالية","العمليات",ReceiptText],["الديون والأقساط","الأقساط",CreditCard]] as const;
const pageSubtitles:Record<string,string> = {"نظرة عامة":"ملخص فلوسك لهذا الشهر","الحسابات":"أرصدتك في مكان واحد","العمليات المالية":"كل الدخل والمصروفات","الميزانيات":"حدود الصرف لكل تصنيف","الديون والأقساط":"الأقساط ومواعيد السداد","التقارير والتحليلات":"وين تروح فلوسك","الإعدادات":"حسابك وتفضيلاتك"};
const expenseCategories = ["السكن","الأكل والمطاعم","السيارة والمواصلات","الفواتير","التسوق","الصحة","الالتزامات","متفرقات"] as const;
const incomeCategories = ["الراتب","دخل إضافي","مكافآت","دخل آخر"] as const;
const expenseHierarchy:Record<string,string[]> = {"السكن":["الإيجار","الكهرباء والمياه"],"الأكل والمطاعم":["مطاعم","مقاضي البيت","القهوة"],"السيارة والمواصلات":["البنزين","الصيانة والزيت","غسيل السيارة"],"الفواتير":["الجوال والإنترنت","فواتير أخرى"],"التسوق":["ملابس","مشتريات شخصية"],"الصحة":["أدوية","مواعيد وعلاج"],"الالتزامات":["أقساط","رسوم أخرى"],"متفرقات":["مصروف آخر"]};
function normalizeCategory(value:string|null|undefined) {
  const aliases:Record<string,string> = {
    "طعام ومقاهي":"الأكل والمطاعم","طعام":"الأكل والمطاعم","الأكل":"الأكل والمطاعم",
    "منزل":"السكن","إيجار":"السكن","سكن":"السكن",
    "سيارة":"المواصلات والسيارة","مواصلات":"المواصلات والسيارة","بنزين":"المواصلات والسيارة",
    "فواتير":"الفواتير والاتصالات","اتصالات":"الفواتير والاتصالات",
    "صحة":"الصحة والعناية","ترفيه":"الترفيه","تسوق":"التسوق","أقساط":"الأقساط والديون",
    "راتب":"الراتب","متفرقات":"متفرقات"
  };
  const v=(value||"").trim();
  return aliases[v] || v || "متفرقات";
}

export default function Home() {
  const supabase = useMemo(() => createClient(), []);
  const [user,setUser] = useState<User|null>(null);
  const [authReady,setAuthReady] = useState(false);
  const [authMode,setAuthMode] = useState<"signin"|"signup">("signin");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [showPassword,setShowPassword] = useState(false);
  const [authMessage,setAuthMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [tx,setTx] = useState<Tx[]>([]);
  const [accountId,setAccountId] = useState<string|null>(null);
  const [accounts,setAccounts] = useState<{id:string;name:string;opening_balance_minor:number}[]>([]);
  const [selectedAccountId,setSelectedAccountId] = useState<string>("all");
  const carouselRef=useRef<HTMLElement|null>(null);
  const [openAccountId,setOpenAccountId] = useState<string|null>(null);
  const [showAllCard,setShowAllCard] = useState(false);
  const [allPull,setAllPull] = useState(0);
  const [allExpanded,setAllExpanded] = useState(false);
  const allAnim=useRef(false);
  const allCompensate=useRef(0);
  const [allCharging,setAllCharging] = useState(false);
  const chargeTimer=useRef<number|undefined>(undefined);
  const defaultAccountSet=useRef(false);
  const pullStart=useRef<{x:number;y:number;armed:boolean}|null>(null);
  const carouselTimer=useRef<number|undefined>(undefined);
  const [accountName,setAccountName] = useState("");
  const [accountOpening,setAccountOpening] = useState("0");
  const [editingAccountId,setEditingAccountId] = useState<string|null>(null);
  const [editingAccountName,setEditingAccountName] = useState("");
  const [showCreateAccount,setShowCreateAccount] = useState(false);
  const [transactionAccountId,setTransactionAccountId] = useState("");
  const [transferOpen,setTransferOpen] = useState(false);
  const [transferFrom,setTransferFrom] = useState("");
  const [transferTo,setTransferTo] = useState("");
  const [transferAmount,setTransferAmount] = useState("");
  const [transferNote,setTransferNote] = useState("");
  const [transfers,setTransfers] = useState<{id?:string;from_account_id:string;to_account_id:string;amount_minor:number;occurred_at:string;description?:string|null}[]>([]);
  const [search,setSearch] = useState("");
  const [modal,setModal] = useState(false);
  const [quickStep,setQuickStep] = useState<1|2|3>(1);
  const [quickTransfer,setQuickTransfer] = useState(false);
  const [kind,setKind] = useState<"income"|"expense">("expense");
  const [isRefund,setIsRefund] = useState(false);
  const [reportCategoryLevel,setReportCategoryLevel] = useState<"main"|"sub">("main");
  const [incomeSources,setIncomeSources] = useState<IncomeSource[]>([]);
  const [incomeSourceRevision,setIncomeSourceRevision] = useState(0);
  const [incomeSourceForm,setIncomeSourceForm] = useState(false);
  const [incomeSourceName,setIncomeSourceName] = useState("");
  const [incomeSourceCategory,setIncomeSourceCategory] = useState("");
  const [incomeSourceAccount,setIncomeSourceAccount] = useState("");
  const [incomeSourceAmount,setIncomeSourceAmount] = useState("");
  const [incomeSourceStart,setIncomeSourceStart] = useState(riyadhDateKey(new Date()));
  const [incomeSourceEnd,setIncomeSourceEnd] = useState("");
  const [notes,setNotes] = useState("");
  const [amount,setAmount] = useState("");
  const [category,setCategory] = useState("مصروف آخر");
  const [mainCategory,setMainCategory] = useState("متفرقات");
  const [personalCategories,setPersonalCategories] = useState<{id:string;name:string;applies_to:string;parent_id:string|null}[]>([]);
  const [newCategoryName,setNewCategoryName] = useState("");
  const [newCategoryKind,setNewCategoryKind] = useState<"expense"|"income">("expense");
  const [newCategoryParent,setNewCategoryParent] = useState("");
  const [active,setActive] = useState("نظرة عامة");
  const [activeRestored,setActiveRestored] = useState(false);
  const [monthStartDay,setMonthStartDay] = useState(1);
  const [settingsTab,setSettingsTab] = useState("الحساب الشخصي");
  const [themeMode,setThemeMode] = useState<"light"|"dark"|"system">("system");
  useEffect(()=>{try{const saved=window.localStorage.getItem("mizani-theme");if(saved==="light"||saved==="dark"||saved==="system")setThemeMode(saved);}catch{}},[]);
  useEffect(()=>{try{window.localStorage.setItem("mizani-theme",themeMode);}catch{}const root=document.documentElement;const dark=themeMode==="dark"||(themeMode==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);root.dataset.theme=dark?"dark":"light";if(themeMode!=="system")return;const media=window.matchMedia("(prefers-color-scheme: dark)");const update=()=>{root.dataset.theme=media.matches?"dark":"light";};media.addEventListener("change",update);return()=>media.removeEventListener("change",update);},[themeMode]);
  const [monthOffset,setMonthOffset] = useState(0);
  useEffect(()=>{try{const saved=window.sessionStorage.getItem("mizani-active-page");if(saved&&nav.some(([label])=>label===saved))setActive(saved);}catch{}setActiveRestored(true);},[]);
  useEffect(()=>{if(!activeRestored)return;try{window.sessionStorage.setItem("mizani-active-page",active);}catch{}},[active,activeRestored]);
  const [monthPickerOpen,setMonthPickerOpen] = useState(false);
  const [menu,setMenu] = useState(false);
  const [notice,setNotice] = useState("");
  const [debts,setDebts] = useState<Debt[]>([]);
  const [expandedDebtId,setExpandedDebtId] = useState<string|null>(null);
  const [paymentAccountId,setPaymentAccountId] = useState("");
  const [installments,setInstallments] = useState<DebtInstallment[]>([]);
  const [debtType,setDebtType] = useState<"fixed"|"variable">("fixed");
  const [debtProvider,setDebtProvider] = useState("");
  const [debtTotalCount,setDebtTotalCount] = useState("12");
  const [variableRows,setVariableRows] = useState<VariableRow[]>([{due_date:riyadhDateKey(new Date()),amount:""}]);
  const [budgets,setBudgets] = useState<{id:string;name:string;amount_minor:number;period:string;starts_on:string;ends_on:string|null;category_id:string|null;account_id:string|null;categories:{name:string}|{name:string}[]|null}[]>([]);
  const [budgetForm,setBudgetForm] = useState(false);
  const [budgetName,setBudgetName] = useState("");
  const [budgetAmount,setBudgetAmount] = useState("");
  const [budgetCategory,setBudgetCategory] = useState("");
  const [budgetAccount,setBudgetAccount] = useState("all");
  const [budgetPeriod,setBudgetPeriod] = useState<"weekly"|"monthly"|"yearly">("monthly");
  const [budgetStart,setBudgetStart] = useState(riyadhDateKey(new Date()));
  const [csvRows,setCsvRows] = useState<{date:string;description:string;amount:number;type:"income"|"expense"}[]>([]);
  const [csvName,setCsvName] = useState("");
  const [debtForm,setDebtForm] = useState(false);
  const [debtName,setDebtName] = useState("");
  const [debtBalance,setDebtBalance] = useState("");
  const [debtInstallment,setDebtInstallment] = useState("");
  const [debtDueDate,setDebtDueDate] = useState(riyadhDateKey(new Date()));
  const [debtCategoryId,setDebtCategoryId] = useState("");
  const [dialog,setDialog] = useState<DialogState|null>(null);
  const askConfirm=useCallback((message:string)=>new Promise<boolean>(resolve=>setDialog({kind:"confirm",message,value:"",danger:/حذف|إلغاء/.test(message),numeric:false,resolve:v=>resolve(v===true)})),[]);
  const askText=useCallback((message:string,initial="")=>new Promise<string|null>(resolve=>setDialog({kind:"text",message,value:initial,danger:false,numeric:/المبلغ/.test(message),resolve:v=>resolve(typeof v==="string"?v:null)})),[]);
  function closeDialog(result:string|boolean|null){dialog?.resolve(result);setDialog(null);}
  useEffect(()=>{if(!notice)return;const keep=/^(تعذر|لا يمكن|لم )/.test(notice)?9000:notice.startsWith("جارٍ")?15000:4500;const timer=window.setTimeout(()=>setNotice(""),keep);return()=>window.clearTimeout(timer);},[notice]);
  const anySheet=!!(dialog||modal||transferOpen||showCreateAccount||monthPickerOpen||menu);
  useEffect(()=>{if(!anySheet)return;const previous=document.body.style.overflow;document.body.style.overflow="hidden";const onKey=(e:KeyboardEvent)=>{if(e.key!=="Escape")return;if(dialog){dialog.resolve(dialog.kind==="confirm"?false:null);setDialog(null);return;}setModal(false);setTransferOpen(false);setShowCreateAccount(false);setMonthPickerOpen(false);setMenu(false);};window.addEventListener("keydown",onKey);return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",onKey);};},[anySheet,dialog]);
  const centreCard=useCallback((id:string,smooth:boolean)=>{const rail=carouselRef.current;if(!rail)return;const card=rail.querySelector<HTMLElement>(`[data-card="${id}"]`);if(!card)return;const r=rail.getBoundingClientRect(),c=card.getBoundingClientRect();const delta=(c.left+c.width/2)-(r.left+r.width/2);if(Math.abs(delta)>2)rail.scrollBy({left:delta,behavior:smooth?"smooth":"auto"});},[]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{if(active!=="نظرة عامة")return;const f=requestAnimationFrame(()=>centreCard(selectedAccountId,false));return()=>cancelAnimationFrame(f);},[active,accounts.length,centreCard]);
  useEffect(()=>{if(defaultAccountSet.current||!accounts.length)return;defaultAccountSet.current=true;if(selectedAccountId==="all")setSelectedAccountId(accounts[0].id);requestAnimationFrame(()=>requestAnimationFrame(()=>{const rail=carouselRef.current;if(rail)rail.scrollTo({left:0});}));},[accounts,selectedAccountId]);
  function pinRailStart(ms:number){const r=carouselRef.current;if(!r)return;r.style.scrollSnapType="none";const until=performance.now()+ms;const tick=()=>{if(r.scrollLeft!==0)r.scrollLeft=0;if(performance.now()<until)requestAnimationFrame(tick);else r.style.scrollSnapType="";};requestAnimationFrame(tick);}
  function railAtStart(){const r=carouselRef.current;return !r||Math.abs(r.scrollLeft)<6;}
  function revealAllCard(){if(showAllCard||allAnim.current)return;allAnim.current=true;try{navigator.vibrate?.(12);}catch{}const go=()=>{setAllExpanded(false);setShowAllCard(true);pinRailStart(1350);requestAnimationFrame(()=>requestAnimationFrame(()=>{setAllExpanded(true);setSelectedAccountId("all");}));window.setTimeout(()=>{allAnim.current=false;},1350);};const r=carouselRef.current;if(r&&!railAtStart()){r.scrollTo({left:0,behavior:"smooth"});window.setTimeout(go,400);}else go();}
  function dropAllCardSilently(){allCompensate.current=1;setShowAllCard(false);setAllExpanded(false);}
  function hideAllCard(){if(!showAllCard||allAnim.current)return;if(selectedAccountId==="all"||railAtStart()){allAnim.current=true;pinRailStart(1000);setAllExpanded(false);if(accounts[0])setSelectedAccountId(accounts[0].id);window.setTimeout(()=>{setShowAllCard(false);allAnim.current=false;},950);}else dropAllCardSilently();}
  useLayoutEffect(()=>{if(showAllCard||!allCompensate.current)return;allCompensate.current=0;const r=carouselRef.current;if(!r)return;r.style.scrollSnapType="none";centreCard(selectedAccountId,false);requestAnimationFrame(()=>{centreCard(selectedAccountId,false);requestAnimationFrame(()=>{r.style.scrollSnapType="";});});// eslint-disable-next-line react-hooks/exhaustive-deps
  },[showAllCard]);
  useEffect(()=>{if(!(showAllCard&&allExpanded&&selectedAccountId!=="all"))return;const t=window.setTimeout(()=>{if(!allAnim.current)dropAllCardSilently();},420);return()=>window.clearTimeout(t);},[showAllCard,allExpanded,selectedAccountId]);
  function onRailTouchStart(e:React.TouchEvent){const rail=carouselRef.current;if(!rail||showAllCard)return;const t=e.touches[0];pullStart.current={x:t.clientX,y:t.clientY,armed:Math.abs(rail.scrollLeft)<6};}
  function stopCharge(){window.clearTimeout(chargeTimer.current);chargeTimer.current=undefined;setAllCharging(false);}
  function onRailTouchMove(e:React.TouchEvent){const st=pullStart.current;if(!st||!st.armed)return;const t=e.touches[0];const dx=st.x-t.clientX;const dy=Math.abs(t.clientY-st.y);if(dy>Math.abs(dx)+6){setAllPull(0);stopCharge();return;}const p=Math.max(0,Math.min(1,dx/70));setAllPull(p);if(p>=1&&chargeTimer.current===undefined){setAllCharging(true);try{navigator.vibrate?.(8);}catch{}chargeTimer.current=window.setTimeout(()=>{chargeTimer.current=undefined;pullStart.current=null;setAllCharging(false);setAllPull(0);revealAllCard();},2000);}else if(p<0.85&&chargeTimer.current!==undefined){stopCharge();}}
  function onRailTouchEnd(){pullStart.current=null;setAllPull(0);stopCharge();}
  function onCarouselScroll(){window.clearTimeout(carouselTimer.current);carouselTimer.current=window.setTimeout(()=>{const rail=carouselRef.current;if(!rail)return;const r=rail.getBoundingClientRect();const mid=r.left+r.width/2;let best:HTMLElement|null=null,dist=Infinity;rail.querySelectorAll<HTMLElement>("[data-card]").forEach(el=>{const b=el.getBoundingClientRect();const d=Math.abs(b.left+b.width/2-mid);if(d<dist){dist=d;best=el;}});const id=(best as HTMLElement|null)?.dataset.card;if(id&&id!=="add"&&!allAnim.current)setSelectedAccountId(prev=>prev===id?prev:id);},90);}
  useEffect(()=>{if(!anySheet||typeof window==="undefined")return;const vv=window.visualViewport;const root=document.documentElement;const y=window.scrollY;const prevHtml=root.style.overflow;root.style.overflow="hidden";const clear=()=>{root.style.removeProperty("--vv-top");root.style.removeProperty("--vv-h");};const sync=()=>{if(!vv)return;if(window.innerHeight-vv.height<80){clear();if(Math.abs(window.scrollY-y)>1)window.scrollTo(0,y);return;}root.style.setProperty("--vv-top",`${Math.max(0,vv.offsetTop)}px`);root.style.setProperty("--vv-h",`${vv.height}px`);};const timers:number[]=[];const later=()=>{timers.forEach(t=>window.clearTimeout(t));timers.length=0;[80,300,600].forEach(ms=>timers.push(window.setTimeout(sync,ms)));};sync();vv?.addEventListener("resize",sync);vv?.addEventListener("scroll",sync);document.addEventListener("focusin",later);document.addEventListener("focusout",later);return()=>{vv?.removeEventListener("resize",sync);vv?.removeEventListener("scroll",sync);document.removeEventListener("focusin",later);document.removeEventListener("focusout",later);timers.forEach(t=>window.clearTimeout(t));clear();root.style.overflow=prevHtml;if(Math.abs(window.scrollY-y)>1)window.scrollTo(0,y);};},[anySheet]);
  useEffect(()=>{if(!modal)return;setQuickStep(1);setQuickTransfer(false);setAmount("");setNotes("");setIsRefund(false);},[modal]);

  useEffect(()=>{
    if(!modal||kind!=="expense")return;
    const parent=personalCategories.find(item=>item.id===mainCategory&&!item.parent_id&&item.applies_to==="expense");
    if(!parent)return;
    const children=personalCategories.filter(item=>item.parent_id===parent.id);
    if(children.length&&!children.some(item=>item.name===category))setCategory(children[0].name);
    else if(!children.length&&category!==parent.name)setCategory(parent.name);
  },[modal,kind,mainCategory,personalCategories,category]);
  useEffect(() => {
    if(!user)return;
    void (async()=>{
      const {data,error}=await supabase.from("categories").select("id,name,applies_to,parent_id").eq("user_id",user.id).order("name");
      if(error){setNotice(error.message);return;}
      const rows=(data??[]) as {id:string;name:string;applies_to:string;parent_id:string|null}[];
      if(rows.length===0){
        for(const parentName of expenseCategories){
          const {data:parent,error:pe}=await supabase.from("categories").insert({user_id:user.id,name:parentName,applies_to:"expense",parent_id:null}).select("id,name,applies_to,parent_id").single();
          if(pe)throw pe;rows.push(parent as {id:string;name:string;applies_to:string;parent_id:string|null});
          for(const childName of (expenseHierarchy[parentName]||[])){
            const {data:child,error:ce}=await supabase.from("categories").insert({user_id:user.id,name:childName,applies_to:"expense",parent_id:parent.id}).select("id,name,applies_to,parent_id").single();
            if(ce)throw ce;rows.push(child as {id:string;name:string;applies_to:string;parent_id:string|null});
          }
        }
      }
      for(const incomeName of incomeCategories){if(!rows.some(x=>!x.parent_id&&x.applies_to==="income"&&x.name===incomeName)){const {data:incomeCat,error:incomeError}=await supabase.from("categories").insert({user_id:user.id,name:incomeName,applies_to:"income",parent_id:null}).select("id,name,applies_to,parent_id").single();if(incomeError)throw incomeError;rows.push(incomeCat as {id:string;name:string;applies_to:string;parent_id:string|null});}}
      setPersonalCategories(rows);
      const firstParent=rows.find(x=>!x.parent_id&&x.applies_to==="expense");
      if(firstParent){setMainCategory(firstParent.id);const firstChild=rows.find(x=>x.parent_id===firstParent.id);setCategory(firstChild?.name||firstParent.name);}
    })().catch(e=>setNotice(errorMessage(e,"تعذر تحميل التصنيفات.")));
    void supabase.from("profiles").select("financial_month_start_day").eq("id",user.id).maybeSingle().then(({data})=>{if(data?.financial_month_start_day)setMonthStartDay(Number(data.financial_month_start_day));});
  },[user,supabase]);

  useEffect(() => {
    let active=true;
    const fallback=window.setTimeout(()=>{if(active)setAuthReady(true);},10000);
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,session) => {
      if(!active)return;
      setUser(session?.user ?? null);
      setAuthReady(true);
      window.clearTimeout(fallback);
    });
    void supabase.auth.getSession().then(({data,error}) => {
      if(!active)return;
      if(error)setNotice("تعذر استعادة جلسة الدخول. سجّل الدخول من جديد.");
      setUser(data.session?.user ?? null);
      setAuthReady(true);
      window.clearTimeout(fallback);
    }).catch(() => {
      if(!active)return;
      setNotice("تعذر الاتصال بخدمة تسجيل الدخول. تحقق من الاتصال ثم حاول تسجيل الدخول.");
      setAuthReady(true);
      window.clearTimeout(fallback);
    });
    return () => {active=false;window.clearTimeout(fallback);subscription.unsubscribe();};
  },[supabase]);

  const loadTransactions = useCallback(async (uid:string) => {
    setBusy(true); setNotice("");
    try {
      const {data:accountRows,error:accountError} = await supabase.from("accounts").select("id,name,opening_balance_minor").eq("user_id",uid).order("created_at",{ascending:true});
      if (accountError) throw accountError;
      let accountList=accountRows??[];
      if (!accountList.length) {
        const {data:newAccount,error} = await supabase.from("accounts").insert({user_id:uid,name:"حسابي الرئيسي",currency:"SAR",opening_balance_minor:0}).select("id,name,opening_balance_minor").single();
        if (error) throw error;
        accountList=[newAccount];
      }
      const loadedAccounts=accountList.map(a=>({id:a.id,name:a.name,opening_balance_minor:Number(a.opening_balance_minor||0)}));
      setAccounts(loadedAccounts);
      const aid = (selectedAccountId!=="all"&&loadedAccounts.some(a=>a.id===selectedAccountId)?selectedAccountId:loadedAccounts[0]?.id) as string|undefined;
      if (!aid) throw new Error("تعذر إنشاء الحساب المالي.");
      setAccountId(aid);
      if(!transferFrom)setTransferFrom(aid);
      if(!transferTo)setTransferTo(loadedAccounts.find(a=>a.id!==aid)?.id||"");
      const {data,error} = await supabase.from("transactions").select("id,type,amount_minor,occurred_at,description,category_id,account_id,categories(name)").eq("user_id",uid).order("occurred_at",{ascending:false});
      if (error) throw error;
      setTx(((data ?? []) as unknown as TransactionRow[]).map((row) => {const categoryName=(Array.isArray(row.categories)?row.categories[0]?.name:row.categories?.name)?.trim()||"بدون تصنيف";return {id:row.id,title:categoryName,notes:row.description||"",category:categoryName,categoryId:row.category_id,date:riyadhDateKey(row.occurred_at),amount:Number(row.amount_minor)/100,kind:row.type,accountId:row.account_id};}));
      const {data:transferRows,error:transferError}=await supabase.from("account_transfers").select("*").eq("user_id",uid);
      if(transferError)throw transferError;
      setTransfers((transferRows??[]) as {id?:string;from_account_id:string;to_account_id:string;amount_minor:number;occurred_at:string;description?:string|null}[]);
    } catch (e:unknown) {
      setNotice(errorMessage(e, "تعذر تحميل البيانات. تحقق من إعدادات Supabase والصلاحيات."));
    } finally { setBusy(false); }
  },[supabase,selectedAccountId,transferFrom,transferTo]);

  useEffect(() => { if(user) void loadTransactions(user.id); else {setTx([]);setAccountId(null);setAccounts([]);setSelectedAccountId("all");} },[user,loadTransactions]);

  async function createAccount(e:React.FormEvent){
    e.preventDefault();if(!user)return;const name=accountName.trim();const opening=Math.round(Number(accountOpening)*100);
    if(!name||!Number.isFinite(opening)||opening<0){setNotice("أدخل اسم الحساب ورصيدًا افتتاحيًا صحيحًا.");return;}
    setBusy(true);setNotice("");
    try{const {data,error}=await supabase.from("accounts").insert({user_id:user.id,name,currency:"SAR",opening_balance_minor:opening}).select("id").single();if(error)throw error;setAccountName("");setAccountOpening("0");setSelectedAccountId(data.id);setShowCreateAccount(false);await loadTransactions(user.id);setNotice("تم إنشاء الحساب بنجاح.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر إنشاء الحساب."));}finally{setBusy(false);}
  }
  async function renameAccount(e:React.FormEvent){
    e.preventDefault();if(!user||!editingAccountId)return;
    const name=editingAccountName.trim();
    if(!name){setNotice("اكتب اسمًا للحساب.");return;}
    setBusy(true);setNotice("");
    try{
      const {error}=await supabase.from("accounts").update({name}).eq("id",editingAccountId).eq("user_id",user.id);
      if(error)throw error;
      setAccounts(current=>current.map(a=>a.id===editingAccountId?{...a,name}:a));
      setEditingAccountId(null);setEditingAccountName("");
      setNotice("تم تحديث اسم الحساب بنجاح.");
    }catch(e:unknown){setNotice(errorMessage(e,"تعذر تغيير اسم الحساب."));}
    finally{setBusy(false);}
  }
  async function deleteAccount(id:string,name:string){
    if(!user||accounts.length<2){setNotice("يجب الاحتفاظ بحساب واحد على الأقل.");return;}
    const {count,error:countError}=await supabase.from("transactions").select("id",{count:"exact",head:true}).eq("user_id",user.id).eq("account_id",id);
    if(countError){setNotice(countError.message);return;}
    const {count:transferCount,error:transferCountError}=await supabase.from("account_transfers").select("id",{count:"exact",head:true}).eq("user_id",user.id).or("from_account_id.eq."+id+",to_account_id.eq."+id);
    if(transferCountError){setNotice(transferCountError.message);return;}
    if((count||0)>0||(transferCount||0)>0){setNotice("لا يمكن حذف حساب مرتبط بعمليات أو تحويلات؛ حفاظًا على السجل المالي.");return;}
    if(!await askConfirm("تأكيد حذف الحساب «"+name+"»؟"))return;
    setBusy(true);try{const {error}=await supabase.from("accounts").delete().eq("id",id).eq("user_id",user.id);if(error)throw error;if(selectedAccountId===id)setSelectedAccountId("all");await loadTransactions(user.id);setNotice("تم حذف الحساب.");}catch(e:unknown){setNotice(errorMessage(e,"تعذر حذف الحساب."));}finally{setBusy(false);}
  }
  async function submitTransfer(e:React.FormEvent){
    e.preventDefault();if(!user)return;const minor=Math.round(Number(transferAmount)*100);
    if(!transferFrom||!transferTo||transferFrom===transferTo||!Number.isFinite(minor)||minor<=0){setNotice("حدد حسابين مختلفين وأدخل مبلغًا صحيحًا.");return;}
    setBusy(true);setNotice("");
    try{const {error}=await supabase.rpc("transfer_between_accounts",{p_from_account_id:transferFrom,p_to_account_id:transferTo,p_amount_minor:minor,p_description:transferNote.trim()});if(error)throw error;setTransferAmount("");setTransferNote("");setTransferOpen(false);setModal(false);await loadTransactions(user.id);setNotice("تم التحويل بين الحسابين بنجاح دون احتسابه دخلًا أو مصروفًا.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر تنفيذ التحويل."));}finally{setBusy(false);}
  }

  async function submitAuth(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setAuthMessage("");
    try {
      if(authMode==="signup") {
        const {data,error} = await supabase.auth.signUp({email:email.trim(),password});
        if(error) throw error;
        if(!data.session) setAuthMessage("تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول.");
        else setAuthMessage("تم إنشاء الحساب بنجاح.");
      } else {
        const {error} = await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
      }
    } catch(e:unknown) { setAuthMessage(errorMessage(e, "تعذر تسجيل الدخول.")); }
    finally {setBusy(false);}
  }

  async function add(e:React.FormEvent) {
    e.preventDefault();
    if(!user || !accountId) {setNotice("لم يتم تجهيز الحساب بعد. حاول مرة أخرى.");return;}
    const n=parseNumeric(amount);
    if(!category.trim()||!Number.isFinite(n)||n<=0)return;
    setBusy(true);setNotice("");
    try {
      let categoryId:string|undefined;
      if(kind==="expense"){
        const parent=personalCategories.find(c=>c.id===mainCategory&&!c.parent_id&&c.applies_to==="expense");
        if(!parent)throw new Error("اختر تصنيفًا رئيسيًا صالحًا.");
        const child=personalCategories.find(c=>c.parent_id===parent.id&&c.name===category);
        categoryId=child?.id||(!personalCategories.some(c=>c.parent_id===parent.id)&&parent.name===category?parent.id:undefined);
        if(!categoryId)throw new Error("اختر التصنيف الفرعي.");
      }else{
        const {data:cat,error:catError}=await supabase.from("categories").select("id").eq("user_id",user.id).eq("name",category).is("parent_id",null).limit(1);
        if(catError)throw catError;categoryId=cat?.[0]?.id;
        if(!categoryId){const {data:nc,error}=await supabase.from("categories").insert({user_id:user.id,name:category,applies_to:"income",parent_id:null}).select("id").single();if(error)throw error;categoryId=nc.id;}
      }
      const signedAmount=Math.round(n*100)*(kind==="expense"&&isRefund?-1:1);
      const {error} = await supabase.from("transactions").insert({user_id:user.id,account_id:transactionAccountId||(selectedAccountId!=="all"?selectedAccountId:accountId),category_id:categoryId,type:kind,amount_minor:signedAmount,description:notes.trim(),occurred_at:new Date().toISOString()});
      if(error) throw error;
      await loadTransactions(user.id);
      setNotes("");setAmount("");setIsRefund(false);if(kind==="income"){setCategory("الراتب");}else{const defaultParent=personalCategories.find(item=>!item.parent_id&&item.applies_to==="expense"&&item.name==="متفرقات")||personalCategories.find(item=>!item.parent_id&&item.applies_to==="expense");if(defaultParent){setMainCategory(defaultParent.id);const defaultChild=personalCategories.find(item=>item.parent_id===defaultParent.id);setCategory(defaultChild?.name||defaultParent.name);}}setModal(false);setNotice("تم حفظ العملية في قاعدة البيانات.");
    } catch(e:unknown) {setNotice(errorMessage(e, "تعذر حفظ العملية."));}
    finally {setBusy(false);}
  }

  useEffect(() => {
    if (!user) return;
    if (active === "الميزانيات") {
      void supabase.from("budgets").select("id,name,amount_minor,period,starts_on,ends_on,category_id,account_id,categories(name)").eq("user_id",user.id).order("starts_on",{ascending:false})
        .then(({data,error}) => { if(error) setNotice(error.message); else setBudgets((data ?? []) as typeof budgets); });
    }
    if (active === "الديون والأقساط" || active === "نظرة عامة") {
      void Promise.all([
        supabase.from("debts").select("id,name,current_balance_minor,installment_minor,next_due_date,debt_type,provider,monthly_due_day,total_installments,expense_category_id").eq("user_id",user.id).order("created_at",{ascending:false}),
        supabase.from("debt_installments").select("id,debt_id,installment_number,due_date,amount_minor,paid_at,payment_note").eq("user_id",user.id).order("due_date",{ascending:true})
      ]).then(([dr,ir])=>{if(dr.error)setNotice(dr.error.message);else setDebts((dr.data??[]) as Debt[]);if(ir.error)setNotice(ir.error.message);else setInstallments((ir.data??[]) as DebtInstallment[]);});
    }
  },[active,user,supabase]);

  async function refreshAllData(){
    if(!user)return;
    setBusy(true);setNotice("");
    try{
      await loadTransactions(user.id);
      const results=await Promise.all([
        supabase.from("budgets").select("id,name,amount_minor,period,starts_on,ends_on,category_id,account_id,categories(name)").eq("user_id",user.id).order("starts_on",{ascending:false}),
        supabase.from("debts").select("id,name,current_balance_minor,installment_minor,next_due_date,debt_type,provider,monthly_due_day,total_installments,expense_category_id").eq("user_id",user.id).order("created_at",{ascending:false}),
        supabase.from("debt_installments").select("id,debt_id,installment_number,due_date,amount_minor,paid_at,payment_note").eq("user_id",user.id).order("due_date",{ascending:true})
      ]);
      const [br,dr,ir]=results;
      if(br.error)throw br.error;if(dr.error)throw dr.error;if(ir.error)throw ir.error;
      setBudgets((br.data??[]) as typeof budgets);setDebts((dr.data??[]) as Debt[]);setInstallments((ir.data??[]) as DebtInstallment[]);
      setNotice("تم تحديث البيانات.");
    }catch(e:unknown){setNotice(errorMessage(e,"تعذر تحديث البيانات. حاول مرة أخرى."));}
    finally{setBusy(false);}
  }

  async function refreshDebts(uid:string) {
    const [dr,ir]=await Promise.all([
      supabase.from("debts").select("id,name,current_balance_minor,installment_minor,next_due_date,debt_type,provider,monthly_due_day,total_installments,expense_category_id").eq("user_id",uid).order("created_at",{ascending:false}),
      supabase.from("debt_installments").select("id,debt_id,installment_number,due_date,amount_minor,paid_at,payment_note").eq("user_id",uid).order("due_date",{ascending:true})
    ]);
    if(dr.error) throw dr.error;if(ir.error) throw ir.error;
    setDebts((dr.data??[]) as Debt[]);setInstallments((ir.data??[]) as DebtInstallment[]);
  }

  async function saveBudget(e:React.FormEvent) {
    e.preventDefault(); if(!user)return;
    const amountMinor=Math.round(Number(budgetAmount)*100);
    if(!budgetName.trim()||!budgetCategory.trim()||!Number.isFinite(amountMinor)||amountMinor<=0||!budgetStart){setNotice("أدخل اسم الميزانية والتصنيف والمبلغ والتاريخ بشكل صحيح.");return;}
    const start=new Date(budgetStart+"T12:00:00"); const end=new Date(start);
    if(budgetPeriod==="weekly")end.setDate(end.getDate()+6);
    else if(budgetPeriod==="monthly"){end.setMonth(end.getMonth()+1);end.setDate(end.getDate()-1);}
    else {end.setFullYear(end.getFullYear()+1);end.setDate(end.getDate()-1);}
    setBusy(true);setNotice("");
    try {
      const selectedCategory=personalCategories.find(c=>c.id===budgetCategory&&c.applies_to==="expense");
      if(!selectedCategory)throw new Error("اختر تصنيفًا من التصنيفات الموجودة في الإعدادات.");
      const categoryId=selectedCategory.id;
      const {error}=await supabase.from("budgets").insert({user_id:user.id,category_id:categoryId,account_id:budgetAccount==="all"?null:budgetAccount,name:budgetName.trim(),amount_minor:amountMinor,period:budgetPeriod,starts_on:budgetStart,ends_on:dateKey(end)});
      if(error)throw error;
      const {data,error:loadError}=await supabase.from("budgets").select("id,name,amount_minor,period,starts_on,ends_on,category_id,account_id,categories(name)").eq("user_id",user.id).order("starts_on",{ascending:false});
      if(loadError)throw loadError;setBudgets((data??[]) as typeof budgets);setBudgetName("");setBudgetAmount("");setBudgetForm(false);setNotice("تم حفظ الميزانية بنجاح.");
    } catch(e:unknown){setNotice(errorMessage(e,"تعذر حفظ الميزانية."));} finally{setBusy(false);}
  }
  async function deleteBudget(id:string,name:string){
    if(!user||!await askConfirm("تأكيد حذف ميزانية "+name+"؟"))return;setBusy(true);setNotice("");
    try{const {error}=await supabase.from("budgets").delete().eq("id",id).eq("user_id",user.id);if(error)throw error;setBudgets(items=>items.filter(item=>item.id!==id));setNotice("تم حذف الميزانية.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر حذف الميزانية."));}finally{setBusy(false);}
  }
  function budgetSpent(b:typeof budgets[number]){
    const selected=personalCategories.find(item=>item.id===b.category_id);
    if(!selected)return 0;
    const categoryIds=new Set(selected.parent_id?[selected.id]:[selected.id,...personalCategories.filter(item=>item.parent_id===selected.id).map(item=>item.id)]);
    return periodTx.filter(t=>t.kind==="expense"&&t.categoryId!==null&&categoryIds.has(t.categoryId)&&(b.account_id===null||t.accountId===b.account_id)).reduce((sum,t)=>sum+Math.round(t.amount*100),0);
  }

  function addVariableRow(){setVariableRows(rows=>[...rows,{due_date:rows[rows.length-1]?.due_date||riyadhDateKey(new Date()),amount:""}]);}
  async function saveDebt(e:React.FormEvent) {
    e.preventDefault();if(!user)return;
    if(!debtName.trim()){setNotice("أدخل اسم الالتزام.");return;}if(!debtCategoryId){setNotice("اختر تصنيف المصروف المرتبط بهذا القسط.");return;}
    let rows:{installment_number:number;due_date:string;amount_minor:number}[]=[];
    if(debtType==="fixed"){
      const installment=Math.round(Number(debtInstallment)*100), count=Number(debtTotalCount), balance=installment*count;
      if(!Number.isFinite(balance)||balance<=0||!Number.isFinite(installment)||installment<=0||!Number.isInteger(count)||count<1||count>600||!debtDueDate){setNotice("تحقق من الرصيد والقسط وعدد الأقساط والتاريخ.");return;}
      const first=new Date(debtDueDate+"T12:00:00");let remaining=balance;
      for(let i=0;i<count&&remaining>0;i++){const date=new Date(first.getFullYear(),first.getMonth()+i,1,12);const day=Math.min(first.getDate(),new Date(date.getFullYear(),date.getMonth()+1,0).getDate());date.setDate(day);const amountMinor=Math.min(installment,remaining);rows.push({installment_number:i+1,due_date:dateKey(date),amount_minor:amountMinor});remaining-=amountMinor;}
      if(remaining>0){setNotice("عدد الأقساط لا يغطي الرصيد كاملًا. زِد عدد الأقساط.");return;}
    }else{
      rows=variableRows.map((r,i)=>({installment_number:i+1,due_date:r.due_date,amount_minor:Math.round(Number(r.amount)*100)})).sort((x,y)=>x.due_date.localeCompare(y.due_date)).map((r,i)=>({...r,installment_number:i+1}));
      if(!rows.length||rows.some(r=>!r.due_date||!Number.isFinite(r.amount_minor)||r.amount_minor<=0)){setNotice("أدخل تاريخًا ومبلغًا صحيحًا لكل دفعة.");return;}
    }
    const total=rows.reduce((s,r)=>s+r.amount_minor,0), firstDate=[...rows].sort((x,y)=>x.due_date.localeCompare(y.due_date))[0].due_date;
    setBusy(true);setNotice("");
    try{
      const {data:debt,error}=await supabase.from("debts").insert({user_id:user.id,name:debtName.trim(),provider:debtProvider.trim(),debt_type:debtType,expense_category_id:debtCategoryId,original_amount_minor:total,current_balance_minor:total,installment_minor:debtType==="fixed"?Math.round(parseNumeric(debtInstallment)*100):Math.max(...rows.map(r=>r.amount_minor)),next_due_date:firstDate,monthly_due_day:debtType==="fixed"?new Date(debtDueDate+"T12:00:00").getDate():null,total_installments:rows.length,start_date:firstDate}).select("id").single();
      if(error)throw error;
      const {error:ie}=await supabase.from("debt_installments").insert(rows.map(r=>({...r,user_id:user.id,debt_id:debt.id})));
      if(ie){await supabase.from("debts").delete().eq("id",debt.id).eq("user_id",user.id);throw ie;}
      await refreshDebts(user.id);setDebtForm(false);setDebtName("");setDebtBalance("");setDebtInstallment("");setDebtProvider("");setDebtTotalCount("12");setDebtType("fixed");setDebtCategoryId("");setVariableRows([{due_date:riyadhDateKey(new Date()),amount:""}]);setNotice("تم حفظ الالتزام وإنشاء مواعيد الاستحقاق.");
    }catch(e:unknown){setNotice(errorMessage(e,"تعذر حفظ الالتزام وجدول الأقساط."));}finally{setBusy(false);}
  }
  async function markInstallmentPaid(item:DebtInstallment){
    if(!user||item.paid_at||busy)return;
    const payFrom=paymentAccountId||(selectedAccountId!=="all"?selectedAccountId:accountId);
    if(!payFrom){setNotice("اختر الحساب الذي تريد السداد منه.");return;}
    setBusy(true);setNotice("");
    try{
      const debt=debts.find(d=>d.id===item.debt_id);if(!debt)throw new Error("تعذر العثور على الالتزام.");
      const {error}=await supabase.rpc("pay_debt_installment",{p_installment_id:item.id,p_account_id:payFrom});
      if(error)throw error;
      if(debt.expense_category_id){const {error:categoryError}=await supabase.from("transactions").update({category_id:debt.expense_category_id}).eq("user_id",user.id).eq("installment_id",item.id);if(categoryError)throw categoryError;}
      await Promise.all([loadTransactions(user.id),refreshDebts(user.id)]);
      setNotice("تم تسجيل سداد القسط وإضافته إلى المصروفات، وتم تحديث الرصيد.");
    }catch(e:unknown){
      setNotice(errorMessage(e,"تعذر تسجيل سداد القسط. لم يتم اعتماد السداد."));
    }finally{setBusy(false);}
  }
  async function undoInstallmentPayment(item:DebtInstallment){
    if(!user||!item.paid_at)return;
    if(!await askConfirm("تأكيد إلغاء سداد هذا القسط؟ سيتم إرجاعه إلى الأقساط غير المسددة وحذف عملية المصروف المرتبطة به."))return;
    setBusy(true);setNotice("");
    try{
      const debt=debts.find(d=>d.id===item.debt_id);
      if(!debt)throw new Error("تعذر العثور على الالتزام المرتبط بالقسط.");
      const {data:initialLinkedTransactions,error:findError}=await supabase.from("transactions").select("id").eq("user_id",user.id).eq("installment_id",item.id).limit(2);
      if(findError)throw findError;
      // Keep this mutable: a unique legacy match may be linked below.
      let linkedTransactions=initialLinkedTransactions;
      // Backward compatibility for payments created before installment_id existed.
      if(!linkedTransactions?.length){
        const description=`سداد قسط ${debt.name}`;
        const occurredAt=new Date(item.due_date+"T12:00:00").toISOString();
        const {data:legacyMatches,error:legacyError}=await supabase.from("transactions").select("id").eq("user_id",user.id).eq("description",description).eq("occurred_at",occurredAt).eq("amount_minor",Number(item.amount_minor)).is("installment_id",null).limit(2);
        if(legacyError)throw legacyError;
        if(legacyMatches?.length===1){
          const {error:linkError}=await supabase.from("transactions").update({installment_id:item.id}).eq("id",legacyMatches[0].id).eq("user_id",user.id).is("installment_id",null);
          if(linkError)throw linkError;
          linkedTransactions=legacyMatches;
        }
      }
      if(!linkedTransactions||linkedTransactions.length!==1)throw new Error("لم أجد مصروفًا واحدًا مرتبطًا بهذا القسط بشكل مؤكد. لم يتم إلغاء السداد لتجنب حذف عملية خاطئة.");
      const {error:deleteTxError}=await supabase.from("transactions").delete().eq("id",linkedTransactions[0].id).eq("user_id",user.id).eq("installment_id",item.id);
      if(deleteTxError)throw deleteTxError;
      const {error:unpayError}=await supabase.from("debt_installments").update({paid_at:null}).eq("id",item.id).eq("user_id",user.id);
      if(unpayError)throw unpayError;
      const remaining=Number(debt.current_balance_minor)+Number(item.amount_minor);
      const next=installments.filter(i=>i.debt_id===item.debt_id&&(!i.paid_at||i.id===item.id)).sort((x,y)=>x.due_date.localeCompare(y.due_date))[0];
      const {error:updateDebtError}=await supabase.from("debts").update({current_balance_minor:remaining,next_due_date:next?.due_date??null}).eq("id",debt.id).eq("user_id",user.id);
      if(updateDebtError)throw updateDebtError;
      await loadTransactions(user.id);
      await refreshDebts(user.id);
      setNotice("تم إلغاء سداد القسط وإرجاع المبلغ إلى الرصيد المتبقي.");
    }catch(e:unknown){setNotice(errorMessage(e,"تعذر إلغاء سداد القسط."));}
    finally{setBusy(false);}
  }
  async function updateDebtCategory(debt:Debt,categoryId:string){
    if(!user||busy||categoryId===(debt.expense_category_id||""))return;
    setBusy(true);setNotice("");
    try{
      const {error}=await supabase.from("debts").update({expense_category_id:categoryId||null}).eq("id",debt.id).eq("user_id",user.id);
      if(error)throw error;
      const paidIds=installments.filter(item=>item.debt_id===debt.id&&!!item.paid_at).map(item=>item.id);
      if(paidIds.length){
        const {error:txError}=await supabase.from("transactions").update({category_id:categoryId||null}).eq("user_id",user.id).in("installment_id",paidIds);
        if(txError)throw txError;
      }
      setDebts(current=>current.map(item=>item.id===debt.id?{...item,expense_category_id:categoryId||null}:item));
      await loadTransactions(user.id);
      setNotice("تم تحديث تصنيف القسط ومصروفات السداد السابقة المرتبطة به.");
    }catch(e:unknown){setNotice(errorMessage(e,"تعذر تحديث تصنيف القسط."));}
    finally{setBusy(false);}
  }

  async function deleteDebt(debt:Debt){
    if(!user||!await askConfirm("تأكيد حذف "+debt.name+" وجميع أقساطه؟ لا يمكن التراجع."))return;setBusy(true);setNotice("");
    try{const {error}=await supabase.from("debts").delete().eq("id",debt.id).eq("user_id",user.id);if(error)throw error;await refreshDebts(user.id);setNotice("تم حذف الالتزام وجميع أقساطه.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر حذف الالتزام."));}finally{setBusy(false);}
  }
  function installmentStatus(item:DebtInstallment){
    if(item.paid_at)return {label:"مسدد",className:"moneyIn"};
    const today=riyadhDateKey(new Date());
    if(item.due_date<today)return {label:"متأخر",className:"moneyOut"};
    if(item.due_date===today)return {label:"مستحق اليوم",className:"moneyOut"};
    return {label:"قادم",className:""};
  }

  async function readBankPdf(file: File) {
    setCsvName(file.name);
    setCsvRows([]);
    setBusy(true);
    setNotice("جارٍ قراءة كشف الحساب واستخراج العمليات...");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/parse-bank-pdf", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر قراءة ملف PDF.");
      const rows = (result.rows || []).map((row: {date:string;description:string;amount:number;type:"income"|"expense"}) => ({
        date: row.date,
        description: row.description || "عملية من كشف البنك",
        amount: Math.abs(Number(row.amount)),
        type: row.type === "income" ? "income" : "expense"
      })).filter((row: {date:string;amount:number}) => /^\\d{4}-\\d{2}-\\d{2}$/.test(row.date) && row.amount > 0 && Number.isFinite(row.amount));
      setCsvRows(rows);
      setNotice(rows.length ? `تم استخراج ${rows.length} عملية من كشف البنك. راجع المعاينة قبل الحفظ؛ راجع نوع كل عملية ووصفها.` : "لم أجد عمليات قابلة للاستيراد في الملف.");
    } catch (e: unknown) {
      setNotice(errorMessage(e, "تعذر قراءة كشف الحساب PDF."));
    } finally {
      setBusy(false);
    }
  }

  function readCsv(file: File) {
    setCsvName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result ?? "").split(/\\r?\\n/).filter(line => line.trim());
      const parsed = lines.slice(1).map(line => {
        const cells = line.split(",").map(cell => cell.trim().replace(/^["']|["']$/g,""));
        const amountValue = Number((cells[2] ?? "").replace(/[^0-9.-]/g,""));
        const rawType = (cells[3] ?? "").toLowerCase();
        return {date:cells[0] || riyadhDateKey(new Date()),description:cells[1] || "عملية مستوردة",amount:Math.abs(amountValue),type:(rawType==="income" || rawType==="دخل" ? "income" : "expense") as "income"|"expense"};
      }).filter(row => row.amount > 0 && Number.isFinite(row.amount));
      setCsvRows(parsed);
      setNotice(parsed.length ? `تمت قراءة ${parsed.length} عملية. راجع المعاينة قبل الحفظ.` : "لم أجد عمليات صالحة. استخدم أعمدة: التاريخ، الوصف، المبلغ، النوع.");
    };
    reader.readAsText(file,"UTF-8");
  }

  async function importCsv() {
    if (!user || !accountId || csvRows.length === 0) return;
    setBusy(true); setNotice("");
    try {
      const {data:existingCats,error:catsError} = await supabase.from("categories").select("id,name").eq("user_id",user.id).limit(100);
      if(catsError) throw catsError;
      let defaultCategoryId = existingCats?.find(item=>item.name==="متفرقات")?.id;
      if(!defaultCategoryId) {
        const {data:newCategory,error} = await supabase.from("categories").insert({user_id:user.id,name:"متفرقات",applies_to:"both"}).select("id").single();
        if(error) throw error;
        defaultCategoryId = newCategory.id;
      }
      const payload = csvRows.map(row=>({user_id:user.id,account_id:accountId,category_id:defaultCategoryId,type:row.type,amount_minor:Math.round(row.amount*100),description:row.description,occurred_at: new Date(row.date+"T12:00:00").toISOString()}));
      const {error} = await supabase.from("transactions").insert(payload);
      if(error) throw error;
      await loadTransactions(user.id);
      setCsvRows([]);setCsvName("");setNotice("تم استيراد العمليات بنجاح.");
    } catch(e:unknown) {setNotice(errorMessage(e,"تعذر استيراد الملف."));}
    finally {setBusy(false);}
  }

  function getFinancialPeriod(offset:number){
    const now=new Date();
    const base=new Date(now.getFullYear(),now.getMonth(),12);
    if(now.getDate()<monthStartDay)base.setMonth(base.getMonth()-1);
    base.setDate(Math.min(monthStartDay,new Date(base.getFullYear(),base.getMonth()+1,0).getDate()));
    base.setMonth(base.getMonth()+offset);
    const end=new Date(base);end.setMonth(end.getMonth()+1);end.setDate(end.getDate()-1);
    return {start:dateKey(base),end:dateKey(end),label:end.toLocaleDateString("en-GB-u-ca-gregory-nu-latn",{month:"long",year:"numeric"})};
  }
  const financialPeriod=getFinancialPeriod(monthOffset);
  useEffect(()=>{if(!user||!accountId)return;let cancelled=false;void(async()=>{try{const {data,error}=await supabase.from("income_sources").select("id,name,category_id,account_id,amount_minor,starts_on,ends_on,active,categories(name)").eq("user_id",user.id).order("starts_on",{ascending:false});if(error)throw error;const sources=(data??[]) as IncomeSource[];if(cancelled)return;setIncomeSources(sources);const actualPeriod=getFinancialPeriod(0);const {error:futureCleanupError}=await supabase.from("transactions").delete().eq("user_id",user.id).not("income_source_id","is",null).gt("income_period_key",actualPeriod.start);if(futureCleanupError)throw futureCleanupError;for(const source of sources){if(!source.active||source.starts_on>financialPeriod.end||(source.ends_on&&source.ends_on<financialPeriod.start))continue;if(financialPeriod.start>actualPeriod.start)continue;const periodKey=financialPeriod.start;const {data:existing,error:findError}=await supabase.from("transactions").select("id").eq("user_id",user.id).eq("income_source_id",source.id).eq("income_period_key",periodKey).limit(1);if(findError)throw findError;if(existing?.length)continue;const transactionDate=source.starts_on>financialPeriod.start?source.starts_on:financialPeriod.start;const {error:insertError}=await supabase.from("transactions").insert({user_id:user.id,account_id:source.account_id||accountId,category_id:source.category_id,type:"income",amount_minor:Number(source.amount_minor),description:source.name,income_source_id:source.id,income_period_key:periodKey,occurred_at:new Date(transactionDate+"T12:00:00").toISOString()});if(insertError&&insertError.code!=="23505")throw insertError;}await loadTransactions(user.id);}catch(e:unknown){if(!cancelled)setNotice(errorMessage(e,"تعذر تجهيز الدخل الثابت للفترة المحددة."));}})();return()=>{cancelled=true;};},[user,accountId,supabase,financialPeriod.start,financialPeriod.end,loadTransactions,incomeSourceRevision]);
  function monthPicker(){
    return <div className="monthPickerRow">
      <button type="button" className={monthPickerOpen?"month open":"month"} onClick={()=>setMonthPickerOpen(v=>!v)} aria-expanded={monthPickerOpen}>{financialPeriod.label}<ChevronLeft size={15} className="monthChevron"/></button>
      {monthPickerOpen&&<div className="overlay" onClick={()=>setMonthPickerOpen(false)}><section className="modal monthSheet" role="dialog" aria-label="اختر الشهر المالي" onClick={e=>e.stopPropagation()}>
        <div className="modalHead"><div><h2>اختر الشهر المالي</h2><p>الشهر الحالي محدد بإطار.</p></div><button type="button" className="close" onClick={()=>setMonthPickerOpen(false)} aria-label="إغلاق اختيار الشهر"><X size={16}/></button></div>
        <div className="monthGrid">{Array.from({length:13},(_,i)=>i-6).map(offset=>{const period=getFinancialPeriod(offset);const current=offset===0;const selected=offset===monthOffset;return <button type="button" key={offset} className={"monthOption"+(selected?" selected":"")+(current?" current":"")} onClick={()=>{setMonthOffset(offset);setMonthPickerOpen(false)}}>{period.label.replace(/ \d{4}$/,"")}<small>{period.label.match(/\d{4}$/)?.[0]}</small></button>})}</div>
      </section></div>}
    </div>;
  }
  const accountTx=useMemo(()=>selectedAccountId==="all"?tx:tx.filter(t=>t.accountId===selectedAccountId),[tx,selectedAccountId]);
  const periodTx=useMemo(()=>accountTx.filter(t=>t.date>=financialPeriod.start&&t.date<=financialPeriod.end),[accountTx,financialPeriod.start,financialPeriod.end]);
  const projectedFixedIncome=useMemo(()=>{if(financialPeriod.start<=getFinancialPeriod(0).start)return 0;return incomeSources.filter(source=>source.active&&source.starts_on<=financialPeriod.end&&(!source.ends_on||source.ends_on>=financialPeriod.start)).reduce((sum,source)=>sum+Number(source.amount_minor)/100,0);},[incomeSources,financialPeriod.start,financialPeriod.end]);
  const income=useMemo(()=>periodTx.filter(t=>t.kind==="income").reduce((sum,t)=>sum+t.amount,0)+projectedFixedIncome,[periodTx,projectedFixedIncome]);
  const expense=useMemo(()=>periodTx.filter(t=>t.kind==="expense").reduce((sum,t)=>sum+t.amount,0),[periodTx]);
  const reportExpenseCategories=useMemo(()=>{const totals=new Map<string,number>();periodTx.filter(t=>t.kind==="expense").forEach(t=>{const cat=personalCategories.find(c=>c.id===t.categoryId);const parent=cat?.parent_id?personalCategories.find(c=>c.id===cat.parent_id):cat;const name=reportCategoryLevel==="main"?(parent?.name||t.category):(cat?.parent_id?t.category:(cat&&personalCategories.some(c=>c.parent_id===cat.id)?cat.name+" (رئيسي)":t.category));totals.set(name,(totals.get(name)||0)+t.amount);});return Array.from(totals.entries()).map(([name,value])=>({name,value})).filter(item=>item.value>0).sort((a,b)=>b.value-a.value);},[periodTx,personalCategories,reportCategoryLevel]);
  const reportPieItems=useMemo(()=>{const top=reportExpenseCategories.slice(0,5);const rest=reportExpenseCategories.slice(5).reduce((sum,item)=>sum+item.value,0);return rest>0?[...top,{name:"تصنيفات أخرى",value:rest}]:top;},[reportExpenseCategories]);
  const reportPieGradient=useMemo(()=>{const colors=["var(--chart-1)","var(--chart-2)","var(--chart-3)","var(--chart-4)","var(--chart-5)","var(--chart-6)"];const total=reportPieItems.reduce((sum,item)=>sum+item.value,0);if(!total)return "conic-gradient(var(--line) 0deg 360deg)";let cursor=0;return "conic-gradient("+reportPieItems.map((item,index)=>{const start=cursor;cursor+=item.value/total*360;return colors[index%colors.length]+" "+start+"deg "+cursor+"deg";}).join(",")+")";},[reportPieItems]);
  const reportMonthlyTrend=useMemo(()=>{const base=new Date(financialPeriod.start+"T12:00:00");return Array.from({length:6},(_,index)=>{const date=new Date(base.getFullYear(),base.getMonth()-5+index,1,12);const key=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");const rows=accountTx.filter(t=>t.date.startsWith(key));return {key,label:new Intl.DateTimeFormat("en",{month:"short"}).format(date),income:rows.filter(t=>t.kind==="income").reduce((sum,t)=>sum+t.amount,0),expense:rows.filter(t=>t.kind==="expense").reduce((sum,t)=>sum+t.amount,0),selected:key===financialPeriod.start.slice(0,7)};});},[accountTx,financialPeriod.start]);
  const reportMaxMonth=Math.max(1,...reportMonthlyTrend.flatMap(m=>[m.income,m.expense]));
  const monthlyInstallments=useMemo(()=>installments.filter(item=>!item.paid_at&&item.due_date>=financialPeriod.start&&item.due_date<=financialPeriod.end).reduce((sum,item)=>sum+Number(item.amount_minor)/100,0),[installments,financialPeriod.start,financialPeriod.end]);
  const monthlyInstallmentCount=useMemo(()=>installments.filter(item=>!item.paid_at&&item.due_date>=financialPeriod.start&&item.due_date<=financialPeriod.end).length,[installments,financialPeriod.start,financialPeriod.end]);
  const todayRiyadh=riyadhDateKey(new Date());
  const upcomingInstallments=useMemo(()=>installments.filter(item=>!item.paid_at&&item.due_date>=financialPeriod.start&&item.due_date<=financialPeriod.end),[installments,financialPeriod.start,financialPeriod.end]);
  const reservedInstallmentAmount=useMemo(()=>upcomingInstallments.reduce((sum,item)=>sum+Number(item.amount_minor)/100,0),[upcomingInstallments]);
  const openingBalanceBeforePeriod=useMemo(()=>{const chosen=selectedAccountId==="all"?accounts:accounts.filter(a=>a.id===selectedAccountId);const opening=chosen.reduce((sum,a)=>sum+a.opening_balance_minor/100,0);const priorTx=accountTx.filter(t=>t.date<financialPeriod.start).reduce((sum,t)=>sum+(t.kind==="income"?t.amount:-t.amount),0);const priorTransfers=transfers.filter(x=>{const date=riyadhDateKey(x.occurred_at);return date<financialPeriod.start&&(selectedAccountId==="all"||x.from_account_id===selectedAccountId||x.to_account_id===selectedAccountId)}).reduce((sum,x)=>sum+(selectedAccountId==="all"?0:(x.to_account_id===selectedAccountId?1:x.from_account_id===selectedAccountId?-1:0))*Number(x.amount_minor)/100,0);return opening+priorTx+priorTransfers;},[accounts,accountTx,financialPeriod.start,selectedAccountId,transfers]);
  const periodRemaining=openingBalanceBeforePeriod+income-expense;
  const availableToSpend=periodRemaining-reservedInstallmentAmount;
  const filtered=periodTx.filter(t=>(t.category+" "+t.notes).toLowerCase().includes(search.toLowerCase()));
  const acctNameOf=(id:string)=>accounts.find(a=>a.id===id)?.name||"حساب";
  const periodTransfers=transfers.map((x,i)=>({key:"tr-"+(x.id||i),date:riyadhDateKey(x.occurred_at),at:x.occurred_at,from:x.from_account_id,to:x.to_account_id,amount:Number(x.amount_minor)/100,notes:(x.description||"").trim()})).filter(x=>x.date>=financialPeriod.start&&x.date<=financialPeriod.end&&(selectedAccountId==="all"||x.from===selectedAccountId||x.to===selectedAccountId)&&("تحويل "+acctNameOf(x.from)+" "+acctNameOf(x.to)+" "+x.notes).toLowerCase().includes(search.toLowerCase()));
  type FeedRow={kind:"tx";date:string;t:typeof filtered[number]}|{kind:"transfer";date:string;x:typeof periodTransfers[number]};
  const feed:FeedRow[]=[...filtered.map(t=>({kind:"tx" as const,date:t.date,t})),...periodTransfers.map(x=>({kind:"transfer" as const,date:x.date,x}))].sort((a,b)=>b.date.localeCompare(a.date));
  const transferCells=(x:typeof periodTransfers[number],withType:boolean)=>{const dir=selectedAccountId==="all"?0:x.to===selectedAccountId?1:-1;return <><td><span className="transferTitle"><ArrowLeftRight size={14}/><b>تحويل</b></span><small className="transferRoute">من {acctNameOf(x.from)} إلى {acctNameOf(x.to)}{x.notes?" · "+x.notes:""}</small></td>{withType&&<td>تحويل</td>}<td>{displayDate(x.date)}</td><td className={"moneyTransfer"+(dir>0?" in":dir<0?" out":"")}>{dir>0?"+":dir<0?"−":""}{formatSAR(x.amount)}</td><td/></>;};
  async function deleteTransaction(item:Tx){
    if(!user||!await askConfirm(`تأكيد حذف عملية ${item.category} بمبلغ ${formatSAR(item.amount)}؟`))return;
    setBusy(true);setNotice("");
    try{const {error}=await supabase.from("transactions").delete().eq("id",item.id).eq("user_id",user.id);if(error)throw error;setTx(items=>items.filter(t=>t.id!==item.id));setNotice("تم حذف العملية بنجاح.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر حذف العملية."));}finally{setBusy(false);}
  }
  async function savePersonalCategory(e:React.FormEvent){
    e.preventDefault();if(!user)return;const name=newCategoryName.trim();if(!name){setNotice("اكتب اسم التصنيف.");return;}
    const parentId=newCategoryParent||null;
    if(personalCategories.some(c=>c.name.toLocaleLowerCase()===name.toLocaleLowerCase()&&c.parent_id===parentId)){setNotice("هذا التصنيف موجود بالفعل ضمن هذا التصنيف الرئيسي.");return;}
    setBusy(true);setNotice("");
    try{const {data,error}=await supabase.from("categories").insert({user_id:user.id,name,applies_to:"expense",parent_id:parentId}).select("id,name,applies_to,parent_id").single();if(error)throw error;setPersonalCategories(items=>[...items,data as {id:string;name:string;applies_to:string;parent_id:string|null}]);setNewCategoryName("");setNewCategoryParent("");setNotice(parentId?"تمت إضافة التصنيف الفرعي.":"تمت إضافة التصنيف الرئيسي.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر إضافة التصنيف."));}finally{setBusy(false);}
  }
  async function deletePersonalCategory(item:{id:string;name:string;applies_to:string;parent_id:string|null}){
    if(!user)return;const ids=[item.id,...(!item.parent_id?personalCategories.filter(c=>c.parent_id===item.id).map(c=>c.id):[])];
    const {count,error:checkError}=await supabase.from("transactions").select("id",{count:"exact",head:true}).eq("user_id",user.id).in("category_id",ids);
    if(checkError){setNotice(errorMessage(checkError,"تعذر التحقق من ارتباط التصنيف بالعمليات."));return;}
    if((count??0)>0){setNotice("لا يمكن حذف هذا التصنيف لأنه مرتبط بعمليات مالية محفوظة.");return;}
    if(!await askConfirm(item.parent_id?"حذف التصنيف الفرعي «"+item.name+"»؟":"حذف التصنيف الرئيسي «"+item.name+"» وفروعه؟"))return;
    setBusy(true);setNotice("");
    try{if(!item.parent_id){const childIds=personalCategories.filter(c=>c.parent_id===item.id).map(c=>c.id);if(childIds.length){const {error:ce}=await supabase.from("categories").delete().eq("user_id",user.id).in("id",childIds);if(ce)throw ce;}}const {error}=await supabase.from("categories").delete().eq("user_id",user.id).eq("id",item.id);if(error)throw error;setPersonalCategories(items=>items.filter(c=>c.id!==item.id&&c.parent_id!==item.id));setNotice("تم حذف التصنيف.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر حذف التصنيف."));}finally{setBusy(false);}
  }
  async function saveMonthStart(e:React.FormEvent){
    e.preventDefault();if(!user)return;setBusy(true);setNotice("");
    try{const {error}=await supabase.from("profiles").upsert({id:user.id,financial_month_start_day:monthStartDay},{onConflict:"id"});if(error)throw error;setMonthOffset(0);setNotice("تم حفظ بداية الشهر المالي.");}
    catch(e:unknown){setNotice(errorMessage(e,"تعذر حفظ الإعدادات."));}finally{setBusy(false);}
  }
  

  if(!authReady) return <main className="loadingScreen" aria-busy="true"><span className="spinner" aria-hidden="true"/><p>جارٍ الاتصال...</p></main>;
  if(!user) return <main className="authScreen"><section className="authCard"><div className="authIntro"><div><div className="brand authBrand"><div className="brandIcon"><Wallet/></div><div><b>ميزانيتي</b><small>إدارة أموالك بوضوح</small></div></div><div className="authBadge"><Sparkles size={26}/></div><h1>{authMode==="signin"?"خلّ فلوسك تحت السيطرة":"ابدأ رحلتك المالية بوضوح"}</h1><p>{authMode==="signin"?"كل دخلك ومصروفاتك والتزاماتك في مكان واحد، بصورة مرتبة وواضحة.":"أنشئ حسابك وتابع دخلك ومصروفاتك والتزاماتك من لوحة واحدة."}</p></div><div className="authTrust"><ShieldCheck size={18}/><span>بياناتك المالية محفوظة بأمان في حسابك</span></div></div><div className="authFormSide"><div className="authHead"><p className="authEyebrow">{authMode==="signin"?"مرحبًا بعودتك":"حساب جديد"}</p><h2>{authMode==="signin"?"تسجيل الدخول":"إنشاء حساب جديد"}</h2><p>أدخل بياناتك للمتابعة إلى ميزانيتي.</p></div><form onSubmit={submitAuth} className="authForm"><label className="authField">البريد الإلكتروني<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label><label className="authField">كلمة المرور<div className="passwordWrap"><input required type={showPassword?"text":"password"} minLength={6} autoComplete={authMode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="أدخل كلمة المرور"/><button type="button" className="passwordToggle" aria-label={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} title={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></div><small>{authMode==="signin"?"أدخل كلمة المرور الخاصة بحسابك.":"يجب أن تتكون كلمة المرور من 6 أحرف على الأقل."}</small></label><button className="primary full authSubmit" disabled={busy} type="submit">{busy?"جارٍ التنفيذ...":authMode==="signin"?"تسجيل الدخول":"إنشاء الحساب"}</button></form>{authMessage&&<p role="status" className="authMessage">{authMessage}</p>}<div className="authSwitch">{authMode==="signin"?"ليس لديك حساب؟":"لديك حساب بالفعل؟"} <button type="button" className="linkButton" onClick={()=>{setAuthMode(authMode==="signin"?"signup":"signin");setAuthMessage("");setShowPassword(false);}}>{authMode==="signin"?"أنشئ حسابًا جديدًا":"سجّل الدخول"}</button></div></div></section></main>;

  return <main className="shell"><aside className={menu?"sidebar open":"sidebar"}><div className="brand"><div className="brandIcon"><Wallet/></div><div><b>ميزانيتي</b><small>إدارة أموالك بوضوح</small></div><button className="close mobile" onClick={()=>setMenu(false)}><X/></button></div><p className="muted navTitle">القائمة الرئيسية</p><nav>{nav.map(([label,Icon])=><button key={label} onClick={()=>{setActive(label);setMenu(false)}} className={(active===label?"nav active":"nav")+(tabs.some(t=>t[0]===label)?" inTabBar":"")}><Icon size={19}/>{label}</button>)}</nav><div className="sideBottom"><div className="privacy"><ShieldCheck/><div><b>بياناتك خاصة</b><small>محفوظة في حسابك</small></div></div><p style={{overflowWrap:"anywhere"}}>{user.email}<small>الريال السعودي · SAR</small></p><button className="outline" onClick={()=>void supabase.auth.signOut()}><LogOut size={16}/> تسجيل الخروج</button></div></aside>{menu&&<div className="sheetBackdrop" onClick={()=>setMenu(false)} aria-hidden="true"/>}<nav className="tabBar" aria-label="التنقل الرئيسي">{tabs.map(([label,short,Icon])=><button key={label} type="button" className={active===label&&!menu?"tabItem active":"tabItem"} aria-current={active===label?"page":undefined} onClick={()=>{setActive(label);setMenu(false);window.scrollTo({top:0,behavior:"smooth"});}}><Icon size={23}/><span>{short}</span></button>)}<button type="button" className={menu||!tabs.some(([label])=>label===active)?"tabItem active":"tabItem"} aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><Ellipsis size={23}/><span>المزيد</span></button></nav><section className="main"><header className="top"><button className="menuBtn mobile" onClick={()=>setMenu(true)} aria-label="فتح القائمة"><Menu/></button><div className="topTitle"><h1>{active}</h1><p>{pageSubtitles[active]}</p></div><div className="topActions"><button className="refreshBtn" onClick={()=>window.location.reload()} title="إعادة تحميل الصفحة كاملة"><RotateCw size={17}/><span>تحديث الصفحة</span></button></div></header>{notice&&<div className="toast" role="status" aria-live="polite"><span>{notice}</span><button type="button" className="toastClose" onClick={()=>setNotice("")} aria-label="إغلاق التنبيه"><X size={15}/></button></div>}
      {active==="الحسابات" && <div className="accountsPage acctPage">
        {(()=>{const total=accounts.reduce((sum,a)=>sum+a.opening_balance_minor/100+tx.filter(t=>t.accountId===a.id&&t.date<=riyadhDateKey(new Date())).reduce((v,t)=>v+(t.kind==="income"?t.amount:-t.amount),0)+transfers.filter(x=>x.to_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0)-transfers.filter(x=>x.from_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0),0);return <section className="acctSummary"><span className="acctSummaryLabel">إجمالي الرصيد</span><strong className={total<0?"moneyOut":""}>{formatSAR(total)}</strong><small>{accounts.length===1?"في حساب واحد":accounts.length===2?"في حسابين":`في ${accounts.length} حسابات`}</small><div className="acctActions"><button type="button" className="acctAction" onClick={()=>{setAccountName("");setAccountOpening("0");setShowCreateAccount(true);}}><span><Plus size={20}/></span>حساب جديد</button><button type="button" className="acctAction" disabled={accounts.length<2} onClick={()=>{setTransferAmount("");setTransferNote("");setTransferOpen(true);}}><span><ArrowLeftRight size={19}/></span>تحويل</button></div></section>})()}
        <h3 className="acctListTitle">حساباتك</h3>
        <section className="acctList">{accounts.map((a,index)=>{const balance=a.opening_balance_minor/100+tx.filter(t=>t.accountId===a.id&&t.date<=riyadhDateKey(new Date())).reduce((v,t)=>v+(t.kind==="income"?t.amount:-t.amount),0)+transfers.filter(x=>x.to_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0)-transfers.filter(x=>x.from_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0);const rows=tx.filter(t=>t.accountId===a.id&&t.date<=riyadhDateKey(new Date()));const income=rows.filter(t=>t.kind==="income").reduce((v,t)=>v+t.amount,0);const expense=rows.filter(t=>t.kind==="expense").reduce((v,t)=>v+t.amount,0);const open=openAccountId===a.id;const chosen=selectedAccountId===a.id;return <article key={a.id} className={"acctItem"+(open?" open":"")}><button type="button" className="acctRow" aria-expanded={open} onClick={()=>setOpenAccountId(open?null:a.id)}><span className={"acctIcon accountTone"+(index%4)}><Wallet size={19}/></span><span className="acctText"><b>{a.name}{chosen&&<em className="acctBadge">المحدد</em>}</b><small>{rows.length} عملية · <span dir="ltr">•••• {a.id.slice(-4)}</span></small></span><strong className={"acctBalance"+(balance<0?" moneyOut":"")}>{formatSAR(balance)}</strong><ChevronLeft size={18} className="acctChevron"/></button>{open&&<div className="acctDetail"><div className="acctFlow"><div><small>الدخل</small><b className="moneyIn">{formatSAR(income)}</b></div><div><small>المصروفات</small><b className="moneyOut">{formatSAR(expense)}</b></div></div>{editingAccountId===a.id?<form className="acctRename" onSubmit={renameAccount}><input autoFocus required maxLength={50} value={editingAccountName} onChange={e=>setEditingAccountName(e.target.value)} placeholder="اسم الحساب" aria-label="اسم الحساب الجديد"/><button type="submit" className="primary" disabled={busy}>{busy?"...":"حفظ"}</button><button type="button" className="outline" disabled={busy} onClick={()=>{setEditingAccountId(null);setEditingAccountName("");}}>إلغاء</button></form>:<div className="acctButtons"><button type="button" className={chosen?"acctBtn chosen":"acctBtn"} disabled={chosen} onClick={()=>setSelectedAccountId(a.id)}>{chosen?"معروض في الرئيسية":"عرضه في الرئيسية"}</button><button type="button" className="acctBtn" disabled={busy} onClick={()=>{setEditingAccountId(a.id);setEditingAccountName(a.name);}}><Pencil size={15}/> تغيير الاسم</button><button type="button" className="acctBtn danger" disabled={busy||accounts.length<2} onClick={()=>void deleteAccount(a.id,a.name)}><Trash2 size={15}/> حذف</button></div>}</div>}</article>})}</section><p className="acctHint">اضغط على الحساب لعرض تفاصيله وتعديله.</p>
        
      </div>}
      {showCreateAccount&&<div className="overlay" onClick={()=>setShowCreateAccount(false)}><section className="modal accountsCreateModal" onClick={e=>e.stopPropagation()}><div className="modalHead"><div><h2>إضافة حساب جديد</h2><p>أدخل اسم الحساب ورصيده الافتتاحي.</p></div><button type="button" className="close" onClick={()=>setShowCreateAccount(false)}><X/></button></div><form className="accountCreateForm" onSubmit={async e=>{await createAccount(e);}}><label className="settingsLabel">اسم الحساب<input required maxLength={50} value={accountName} onChange={e=>setAccountName(e.target.value)} placeholder="مثال: الحساب الجاري"/></label><label className="settingsLabel">الرصيد الافتتاحي (ر.س)<input type="text" inputMode="decimal" min="0" step="0.01" required value={accountOpening} onChange={e=>setAccountOpening(normalizeDigits(e.target.value))}/></label><div className="accountsModalActions"><button className="primary" disabled={busy} type="submit"><Plus size={16}/> {busy?"جارٍ الإنشاء...":"إنشاء الحساب"}</button><button type="button" className="outline" disabled={busy} onClick={()=>setShowCreateAccount(false)}>إلغاء</button></div></form><p className="accountsDeleteHint">الحسابات المرتبطة بعمليات لا يمكن حذفها للحفاظ على سجلك المالي.</p></section></div>}
{active==="نظرة عامة" && <>
        {monthPicker()}
        
        <div className={"walletWrap"+(showAllCard?" allShown":"")} style={{"--pull":allPull} as React.CSSProperties}><button type="button" className={"allToggle"+(showAllCard?" on":"")} aria-pressed={showAllCard} aria-label={showAllCard?"إخفاء جميع الحسابات":"عرض جميع الحسابات"} onClick={()=>showAllCard?hideAllCard():revealAllCard()}>{showAllCard?<X size={18}/>:<Layers size={18}/>}</button>{!showAllCard&&selectedAccountId===accounts[0]?.id&&<span className="pullHint" aria-hidden="true"><i/></span>}<span className={"allPeek"+(allCharging?" charging":"")} aria-hidden="true"><svg className="allRing" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/></svg><Layers size={20}/></span><section className="accountCarousel" aria-label="اختيار الحساب" ref={carouselRef} onScroll={onCarouselScroll} onTouchStart={onRailTouchStart} onTouchMove={onRailTouchMove} onTouchEnd={onRailTouchEnd} onTouchCancel={onRailTouchEnd}>{showAllCard&&<button type="button" data-card="all" aria-pressed={selectedAccountId==="all"} className={"accountCard allAccounts"+(allExpanded?"":" collapsed")+(selectedAccountId==="all"?" selected":"")} onClick={()=>{setSelectedAccountId("all");centreCard("all",true);}}><div className="cardTop"><b>جميع الحسابات</b><span className="cardChip"><Wallet size={18}/></span></div><div className="cardBottom"><small>الرصيد الكلي</small><strong>{formatSAR(accounts.reduce((sum,a)=>sum+a.opening_balance_minor/100+tx.filter(t=>t.accountId===a.id&&t.date<=riyadhDateKey(new Date())).reduce((v,t)=>v+(t.kind==="income"?t.amount:-t.amount),0)+transfers.filter(x=>x.to_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0)-transfers.filter(x=>x.from_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0),0))}</strong><span className="cardMeta">{accounts.length} {accounts.length===1?"حساب":accounts.length===2?"حسابان":"حسابات"}</span></div></button>}{accounts.map((a,index)=>{const balance=a.opening_balance_minor/100+tx.filter(t=>t.accountId===a.id&&t.date<=riyadhDateKey(new Date())).reduce((v,t)=>v+(t.kind==="income"?t.amount:-t.amount),0)+transfers.filter(x=>x.to_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0)-transfers.filter(x=>x.from_account_id===a.id).reduce((v,x)=>v+Number(x.amount_minor)/100,0);return <button type="button" key={a.id} data-card={a.id} aria-pressed={selectedAccountId===a.id} className={"accountCard accountTone"+(index%4)+(selectedAccountId===a.id?" selected":"")} onClick={()=>{setSelectedAccountId(a.id);centreCard(a.id,true);}}><div className="cardTop"><b>{a.name}</b><span className="cardChip"><Wallet size={18}/></span></div><div className="cardBottom"><small>الرصيد الحالي</small><strong>{formatSAR(balance)}</strong><span className="cardMeta">•••• {a.id.slice(-4)}</span></div></button>})}<button type="button" data-card="add" className="accountCard addAccountCard" onClick={()=>setActive("الحسابات")}><span className="accountPlus"><Plus size={22}/></span><b>حساب جديد</b></button></section><div className="walletDots" aria-hidden="true">{[...(showAllCard?["all"]:[]),...accounts.map(a=>a.id)].map(id=><i key={id} className={selectedAccountId===id?"on":""}/>)}</div></div><section className="summaryDuo"><article className="duoItem"><span className="duoIcon spend"><Wallet size={18}/></span><span className="duoLabel">المتاح للصرف</span><strong className={availableToSpend<0?"moneyOut":""}>{formatSAR(availableToSpend)}</strong><small>بعد خصم أقساط الفترة</small></article><article className="duoItem"><span className="duoIcon left"><TrendingUp size={18}/></span><span className="duoLabel">المتبقي من الدخل</span><strong className={periodRemaining<0?"moneyOut":""}>{formatSAR(periodRemaining)}</strong><small>يشمل الرصيد المرحّل</small></article></section>
<div className="cards homeStats"><article className="stat"><span>الدخل</span><div className="statIcon green"><TrendingUp/></div><strong>{formatSAR(income)}</strong><small>إجمالي الدخل المسجل</small></article><article className="stat"><span>المصروفات</span><div className="statIcon red"><TrendingDown/></div><strong>{formatSAR(expense)}</strong><small>إجمالي المصروفات المسجلة</small></article></div>
        <div className="contentGrid"><section className="panel"><div className="panelHead"><div><h3>آخر العمليات</h3><p>{busy?"جارٍ تحديث البيانات...":"العمليات المحفوظة"}</p></div><label className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث بالتصنيف أو الملاحظات"/></label></div><div className="tableWrap"><table className="txTable txHome"><thead><tr><th>التصنيف والملاحظات</th><th>التاريخ</th><th>المبلغ</th><th>إجراء</th></tr></thead><tbody>{feed.slice(0,5).map(row=>row.kind==="transfer"?<tr key={row.x.key} className="transferRow">{transferCells(row.x,false)}</tr>:(t=>(<tr key={t.id}><td><b>{t.category}</b>{t.notes&&<small style={{display:"block",color:"var(--muted)",marginTop:4}}>{t.notes}</small>}</td><td>{displayDate(t.date)}</td><td className={t.kind==="income"?"moneyIn":t.amount<0?"moneyIn":"moneyOut"}>{t.amount<0?"−":t.kind==="income"?"+":"−"}{formatSAR(Math.abs(t.amount))}</td><td><div style={{display:"flex",gap:6,alignItems:"center"}}>{}<button className="close" title="حذف العملية" aria-label="حذف العملية" disabled={busy} onClick={()=>void deleteTransaction(t)}><X size={16}/></button></div></td></tr>))(row.t))}</tbody></table>{feed.length===0&&<p className="empty">{busy?"جارٍ تحميل العمليات...":"لا توجد عمليات محفوظة بعد."}</p>}</div><button className="outline homeAllTransactions" onClick={()=>setActive("العمليات المالية")}>عرض كل العمليات <ChevronLeft size={16}/></button></section><aside className="panel sidePanel homeObligations"><div className="panelHead"><div><h3>الالتزامات القادمة</h3><p>الأقساط غير المسددة خلال الفترة</p></div><CreditCard size={20}/></div><strong className="homeObligationAmount">{formatSAR(monthlyInstallments)}</strong><p>{monthlyInstallmentCount} قسط غير مسدد</p><button className="outline" onClick={()=>setActive("الديون والأقساط")}>عرض الالتزامات <ChevronLeft size={16}/></button></aside></div>
      </>}
      {active==="العمليات المالية" && <>{monthPicker()}<section className="panel"><div className="panelHead"><div><h3>كل العمليات المالية</h3><p>{filtered.length} عملية مسجلة{periodTransfers.length?` · ${periodTransfers.length} ${periodTransfers.length===1?"تحويل":"تحويلات"}`:""}</p></div><label className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث بالتصنيف أو الملاحظات"/></label></div><div className="tableWrap"><table className="txTable txAll"><thead><tr><th>التصنيف والملاحظات</th><th>النوع</th><th>التاريخ</th><th>المبلغ</th><th>إجراء</th></tr></thead><tbody>{feed.map(row=>row.kind==="transfer"?<tr key={row.x.key} className="transferRow">{transferCells(row.x,true)}</tr>:(t=>(<tr key={t.id}><td><b>{t.category}</b>{t.notes&&<small style={{display:"block",color:"var(--muted)",marginTop:4}}>{t.notes}</small>}</td><td>{t.kind==="income"?"دخل":"مصروف"}</td><td>{displayDate(t.date)}</td><td className={t.kind==="income"?"moneyIn":"moneyOut"}>{t.kind==="income"?"+":"−"}{formatSAR(t.amount)}</td><td><button className="close" title="حذف العملية" aria-label="حذف العملية" disabled={busy} onClick={()=>void deleteTransaction(t)}><X size={16}/></button></td></tr>))(row.t))}</tbody></table>{!feed.length&&<p className="empty">لا توجد عمليات مطابقة للبحث.</p>}</div></section></>}
      {active==="الإعدادات" && <div className="settingsPage">
        <section className="panel settingsNav"><h3>الإعدادات</h3>
          <div className="settingsChoices">
            {["الحساب الشخصي","التصنيفات","الدخل الثابت والفترة المالية","استيراد كشف الحساب","التنبيهات والتذكيرات","المظهر والتخصيص"].map(name=><button type="button" key={name} className={settingsTab===name?"settingsChoice selected":"settingsChoice"} onClick={()=>setSettingsTab(name)}>{name}<ChevronLeft size={16}/></button>)}
          </div>
        </section>
        {settingsTab==="التصنيفات" && <section className="panel settingsPanel"><h3>إدارة تصنيفات المصروفات</h3><p className="settingsMuted">أضف تصنيفًا رئيسيًا أو فرعيًا، واحذف ما لا تحتاجه. تصنيفات الدخل تبقى ثابتة.</p><form onSubmit={savePersonalCategory} className="settingsForm"><label className="settingsLabel">اسم التصنيف<input required maxLength={40} value={newCategoryName} onChange={e=>setNewCategoryName(e.target.value)} placeholder="مثال: السيارة أو البنزين"/></label><label className="settingsLabel">التصنيف الرئيسي<select value={newCategoryParent} onChange={e=>setNewCategoryParent(e.target.value)}><option value="">تصنيف رئيسي جديد</option>{personalCategories.filter(x=>!x.parent_id&&x.applies_to==="expense").map(x=><option key={x.id} value={x.id}>{x.name} — إضافة فرعي</option>)}</select></label><button className="primary" type="submit" disabled={busy}><Plus size={16}/>{newCategoryParent?" إضافة تصنيف فرعي":" إضافة تصنيف رئيسي"}</button></form><div className="catList"><h4>التصنيفات الرئيسية والفرعية</h4>{personalCategories.filter(x=>!x.parent_id&&x.applies_to==="expense").map(parent=><div key={parent.id} className="catGroup"><div className="catRow catParent"><b>{parent.name}</b><div className="rowActions"><button type="button" className="outline" disabled={busy} onClick={async()=>{const name=(await askText("الاسم الجديد للتصنيف",parent.name))?.trim();if(!user||!name||name===parent.name)return;setBusy(true);const {error}=await supabase.from("categories").update({name}).eq("id",parent.id).eq("user_id",user.id);setBusy(false);if(error){setNotice(errorMessage(error,"تعذر تعديل التصنيف."));return;}setPersonalCategories(items=>items.map(c=>c.id===parent.id?{...c,name}:c));setNotice("تم تعديل اسم التصنيف.");}}>تعديل الاسم</button><button type="button" className="outline" disabled={busy} onClick={()=>void deletePersonalCategory(parent)}>حذف الرئيسي</button></div></div>{personalCategories.filter(x=>x.parent_id===parent.id).map(child=><div key={child.id} className="catRow"><span>{child.name}</span><div className="rowActions"><button type="button" className="outline" disabled={busy} onClick={async()=>{const name=(await askText("الاسم الجديد للتصنيف",child.name))?.trim();if(!user||!name||name===child.name)return;setBusy(true);const {error}=await supabase.from("categories").update({name}).eq("id",child.id).eq("user_id",user.id);setBusy(false);if(error){setNotice(errorMessage(error,"تعذر تعديل التصنيف."));return;}setPersonalCategories(items=>items.map(c=>c.id===child.id?{...c,name}:c));setNotice("تم تعديل اسم التصنيف.");}}>تعديل</button><button type="button" className="close" disabled={busy} title="حذف الفرعي" onClick={()=>void deletePersonalCategory(child)}><X size={15}/></button></div></div>)}</div>)}{personalCategories.every(x=>x.parent_id||x.applies_to!=="expense")&&<p className="settingsMuted">لا توجد تصنيفات رئيسية بعد.</p>}</div></section>}
        {settingsTab==="الحساب الشخصي" && <section className="panel settingsPanel"><h3>الحساب الشخصي</h3>
          <label className="settingsLabel">البريد الإلكتروني<input value={user.email||""} readOnly aria-label="البريد الإلكتروني"/></label>
          <form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const next=String(data.get("newPassword")||"");const confirm=String(data.get("confirmPassword")||"");if(next.length<8){setNotice("كلمة المرور يجب أن تكون 8 أحرف على الأقل.");return;}if(next!==confirm){setNotice("كلمتا المرور غير متطابقتين.");return;}setBusy(true);setNotice("");const {error}=await supabase.auth.updateUser({password:next});setBusy(false);if(error){setNotice(error.message);return;}form.reset();setNotice("تم تغيير كلمة المرور بنجاح.");}} className="settingsPassword">
            <h4>تغيير كلمة المرور</h4><label className="settingsLabel">كلمة المرور الجديدة<input name="newPassword" type="password" minLength={8} autoComplete="new-password" required placeholder="8 أحرف على الأقل"/></label>
            <label className="settingsLabel">تأكيد كلمة المرور<input name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required placeholder="أعد كتابة كلمة المرور"/></label>
            <button className="primary" type="submit" disabled={busy}>{busy?"جارٍ الحفظ...":"تغيير كلمة المرور"}</button>
          </form>
          
          <button className="outline" onClick={()=>void supabase.auth.signOut()}><LogOut size={16}/> تسجيل الخروج</button>
        </section>}
        {settingsTab==="الدخل الثابت والفترة المالية" && <section className="panel settingsPanel"><div className="panelHead"><div><h3>الدخل الثابت</h3><p>مصادر دخل شهرية تتولد مرة واحدة لكل فترة مالية.</p></div><button type="button" className="primary" onClick={()=>setIncomeSourceForm(v=>!v)}><Plus size={16}/>{incomeSourceForm?"إلغاء":"إضافة مصدر دخل"}</button></div>{incomeSourceForm&&<form className="settingsForm" onSubmit={async e=>{e.preventDefault();if(!user)return;const minor=Math.round(Number(incomeSourceAmount)*100);if(!incomeSourceName.trim()||!incomeSourceCategory||minor<=0||!Number.isFinite(minor)||!incomeSourceStart||(incomeSourceEnd&&incomeSourceEnd<incomeSourceStart)){setNotice("تحقق من اسم المصدر والتصنيف والمبلغ والتواريخ.");return;}setBusy(true);try{const {error}=await supabase.from("income_sources").insert({user_id:user.id,name:incomeSourceName.trim(),category_id:incomeSourceCategory,account_id:incomeSourceAccount||accountId,amount_minor:minor,starts_on:incomeSourceStart,ends_on:incomeSourceEnd||null,active:true});if(error)throw error;setIncomeSourceName("");setIncomeSourceAmount("");setIncomeSourceEnd("");setIncomeSourceForm(false);setIncomeSourceRevision(v=>v+1);setNotice("تم حفظ مصدر الدخل وسيُنشأ قيده الشهري تلقائيًا.");}catch(e:unknown){setNotice(errorMessage(e,"تعذر حفظ مصدر الدخل."));}finally{setBusy(false);}}}><label className="settingsLabel">اسم المصدر<input required value={incomeSourceName} onChange={e=>setIncomeSourceName(e.target.value)} placeholder="مثال: الراتب"/></label><label className="settingsLabel">التصنيف<select required value={incomeSourceCategory} onChange={e=>setIncomeSourceCategory(e.target.value)}><option value="">اختر تصنيف الدخل</option>{personalCategories.filter(c=>!c.parent_id&&c.applies_to==="income").map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="settingsLabel">الحساب<select required value={incomeSourceAccount||accountId||""} onChange={e=>setIncomeSourceAccount(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label className="settingsLabel">المبلغ الشهري (ر.س)<input required type="text" inputMode="decimal" min="0.01" step="0.01" value={incomeSourceAmount} onChange={e=>setIncomeSourceAmount(normalizeDigits(e.target.value))}/></label><label className="settingsLabel">تاريخ البداية<input required type="date" value={incomeSourceStart} onChange={e=>setIncomeSourceStart(e.target.value)}/></label><label className="settingsLabel">تاريخ النهاية (اختياري)<input type="date" min={incomeSourceStart} value={incomeSourceEnd} onChange={e=>setIncomeSourceEnd(e.target.value)}/></label><button className="primary" type="submit" disabled={busy}>حفظ مصدر الدخل</button></form>}{incomeSources.length===0?<p className="empty">لا توجد مصادر دخل ثابتة.</p>:<div className="itemList">{incomeSources.map(source=>{const cn=Array.isArray(source.categories)?source.categories[0]?.name:source.categories?.name;return <article key={source.id} className="budgetItem"><div className="budgetItemHead"><div><b>{source.name}</b><p>{cn||"بدون تصنيف"} · {accounts.find(a=>a.id===source.account_id)?.name||"الحساب الرئيسي"} · {displayDate(source.starts_on)} إلى {source.ends_on?displayDate(source.ends_on):"مستمر"} · {source.active?"نشط":"متوقف"}</p></div><strong>{formatSAR(Number(source.amount_minor)/100)} / شهر</strong></div><div className="rowActions itemActions"><button type="button" className="outline" disabled={busy} onClick={async()=>{const name=await askText("اسم مصدر الدخل",source.name);if(name===null||!name.trim())return;const val=await askText("المبلغ الشهري بالريال",String(Number(source.amount_minor)/100));if(val===null)return;const minor=Math.round(Number(val)*100);if(minor<=0||!Number.isFinite(minor)){setNotice("أدخل مبلغًا صحيحًا.");return;}setBusy(true);const {error}=await supabase.from("income_sources").update({name:name.trim(),amount_minor:minor}).eq("id",source.id).eq("user_id",user.id);setBusy(false);if(error){setNotice(errorMessage(error,"تعذر تعديل المصدر."));return;}setIncomeSources(items=>items.map(x=>x.id===source.id?{...x,name:name.trim(),amount_minor:minor}:x));setNotice("تم تعديل مصدر الدخل.");}}>تعديل</button><button type="button" className="outline" disabled={busy} onClick={async()=>{const active=!source.active;setBusy(true);const {error}=await supabase.from("income_sources").update({active}).eq("id",source.id).eq("user_id",user.id);setBusy(false);if(error){setNotice(errorMessage(error,"تعذر تغيير حالة المصدر."));return;}setIncomeSources(items=>items.map(x=>x.id===source.id?{...x,active}:x));setNotice(active?"تم تفعيل المصدر.":"تم إيقاف المصدر.");}}>{source.active?"إيقاف":"تفعيل"}</button><button type="button" className="outline" disabled={busy} onClick={async()=>{if(!await askConfirm("حذف المصدر والقيود التلقائية للفترة الحالية والفترات القادمة؟ ستبقى القيود التاريخية السابقة محفوظة."))return;setBusy(true);setNotice("");try{const {error:txError}=await supabase.from("transactions").delete().eq("user_id",user.id).eq("income_source_id",source.id).gte("income_period_key",financialPeriod.start);if(txError)throw txError;const {error}=await supabase.from("income_sources").delete().eq("id",source.id).eq("user_id",user.id);if(error)throw error;setIncomeSources(items=>items.filter(x=>x.id!==source.id));await loadTransactions(user.id);setNotice("تم حذف المصدر وقيوده التلقائية الحالية والمستقبلية، مع الاحتفاظ بالقيود التاريخية.");}catch(e:unknown){setNotice(errorMessage(e,"تعذر حذف المصدر بالكامل. حدّث الصفحة وتحقق من البيانات."));}finally{setBusy(false);}}}>حذف</button></div></article>})}</div>}</section>}
        {settingsTab==="الدخل الثابت والفترة المالية" && <section className="panel settingsPanel"><h3>الراتب والفترة المالية</h3><form onSubmit={saveMonthStart} className="settingsForm"><label className="settingsLabel">بداية الشهر المالي<select value={monthStartDay} onChange={e=>setMonthStartDay(Number(e.target.value))}>{Array.from({length:28},(_,i)=>i+1).map(day=><option key={day} value={day}>يوم {day} من كل شهر</option>)}</select></label><button className="primary" type="submit" disabled={busy}>{busy?"جارٍ الحفظ...":"حفظ"}</button></form></section>}
        {settingsTab==="التنبيهات والتذكيرات" && <section className="panel settingsPanel"><h3>التنبيهات والتذكيرات</h3><p className="settingsMuted">التنبيهات التلقائية غير مفعلة حاليًا.</p></section>}
        {settingsTab==="المظهر والتخصيص" && <section className="panel settingsPanel"><h3>المظهر</h3><label className="settingsLabel">الثيم<select value={themeMode} onChange={e=>setThemeMode(e.target.value as "light"|"dark"|"system")}><option value="system">حسب إعدادات الهاتف</option><option value="light">فاتح</option><option value="dark">داكن</option></select></label></section>}
        {settingsTab==="استيراد كشف الحساب" && <section className="panel settingsPanel"><h3>استيراد كشف حساب بنكي PDF</h3><p className="settingsMuted">ارفع كشف الحساب بصيغة PDF مباشرة. سنستخرج العمليات تلقائيًا، وتقدر تراجع المعاينة قبل حفظها في حسابك.</p><label className="settingsLabel">اختيار كشف الحساب PDF<input type="file" accept=".pdf,application/pdf" onChange={e=>{const file=e.target.files?.[0];if(file)void readBankPdf(file);}}/></label>{csvName&&<p className="settingsMuted">الملف: {csvName}</p>}{csvRows.length>0&&<><h3>معاينة قبل الحفظ ({csvRows.length} عملية)</h3><div className="tableWrap"><table><thead><tr><th>التاريخ</th><th>الوصف</th><th>النوع</th><th>المبلغ</th></tr></thead><tbody>{csvRows.slice(0,10).map((row,i)=><tr key={i}><td>{row.date}</td><td>{row.description}</td><td>{row.type==="income"?"دخل":"مصروف"}</td><td>{formatSAR(row.amount)}</td></tr>)}</tbody></table></div><button className="primary" disabled={busy} onClick={()=>void importCsv()}>{busy?"جارٍ الاستيراد...":`حفظ ${csvRows.length} عملية في حسابك`}</button></>}</section>}
      </div>}
      {active==="الميزانيات" && <>{monthPicker()}<section className="panel">
        <div className="panelHead"><div><h3>الميزانيات</h3><p>متابعة الصرف في الفترة المالية المحددة</p></div><button className="primary" onClick={()=>setBudgetForm(v=>!v)}><Plus size={17}/>{budgetForm?"إلغاء":"إضافة ميزانية"}</button></div>
        {budgetForm&&<form onSubmit={saveBudget} className="budgetForm">
          <div className="budgetFields">
            <label className="budgetField budgetCategoryField">التصنيف<select required value={budgetCategory} onChange={e=>setBudgetCategory(e.target.value)}><option value="" disabled>اختر تصنيفًا</option>{personalCategories.filter(c=>!c.parent_id&&c.applies_to==="expense").map(parent=><option key={parent.id} value={parent.id}>{parent.name} — رئيسي (يشمل الفروع)</option>)}{personalCategories.filter(c=>c.parent_id&&c.applies_to==="expense").map(child=><option key={child.id} value={child.id}>{personalCategories.find(p=>p.id===child.parent_id)?.name} — {child.name} (فرعي)</option>)}</select><small>التصنيف الرئيسي يحتسب جميع فروعه، والفرعي يحتسب مصروفاته فقط.</small></label>
            <label className="budgetField">اسم الميزانية<input required value={budgetName} onChange={e=>setBudgetName(e.target.value)} placeholder="مثال: ميزانية المطاعم"/></label><label className="budgetField">الحساب<select value={budgetAccount} onChange={e=>setBudgetAccount(e.target.value)}><option value="all">جميع الحسابات</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label className="budgetField">الحد المالي (ر.س)<input required type="text" inputMode="decimal" min="0.01" step="0.01" value={budgetAmount} onChange={e=>setBudgetAmount(normalizeDigits(e.target.value))} placeholder="1000"/></label>
            <label className="budgetField">الفترة<select value={budgetPeriod} onChange={e=>setBudgetPeriod(e.target.value as "weekly"|"monthly"|"yearly")}><option value="weekly">أسبوعية</option><option value="monthly">شهرية</option><option value="yearly">سنوية</option></select></label>
            <label className="budgetField">تاريخ البداية<input required type="date" value={budgetStart} onChange={e=>setBudgetStart(e.target.value)}/></label>
          </div>
          <p className="budgetHint">يُحسب الصرف تلقائيًا من العمليات المسجلة ضمن التصنيف والفترة المحددين.</p>
          <button className="primary budgetSave" type="submit" disabled={busy}>{busy?"جارٍ الحفظ...":"حفظ الميزانية"}</button>
        </form>}
        {budgets.length===0?<p className="empty">ما عندك ميزانيات حاليًا. اضغط «إضافة ميزانية» لإنشاء أول ميزانية من هنا.</p>:<div className="itemList">{budgets.map(b=>{const spent=budgetSpent(b),limit=Number(b.amount_minor),pct=limit?Math.round(spent/limit*100):0;const rawCat=Array.isArray(b.categories)?b.categories[0]?.name:b.categories?.name;const cat=rawCat||"بدون تصنيف";const selectedBudgetCategory=personalCategories.find(c=>c.id===b.category_id);const isParent=!!selectedBudgetCategory&&!selectedBudgetCategory.parent_id;return <article key={b.id} className="budgetItem">
          <div className="budgetItemHead"><div><h3>{b.name}</h3><p>{cat}{isParent?" — يشمل الفروع":""} · {({weekly:"أسبوعية",monthly:"شهرية",yearly:"سنوية"} as Record<string,string>)[b.period]||b.period} · {displayDate(b.starts_on)} إلى {b.ends_on?displayDate(b.ends_on):"مفتوح"}</p></div><button className="close" title="حذف الميزانية" onClick={()=>void deleteBudget(b.id,b.name)}><X size={16}/></button></div>
          <div className="budgetNumbers"><span>المصروف: <b>{formatSAR(spent/100)}</b></span><span>الحد: <b>{formatSAR(limit/100)}</b></span><span className={spent>limit?"moneyOut":"moneyIn"}>{spent>limit?"تجاوزت الحد":"المتبقي"}: <b>{formatSAR(Math.abs(limit-spent)/100)}</b></span></div>
          <div className="bar budgetBar"><span style={{width:Math.min(100,pct)+"%",background:spent>limit?"var(--red)":undefined}}/></div><small className="budgetPct">{pct}% من الميزانية مستخدم</small>
        </article>})}</div>}
      </section></>}
      {active==="الديون والأقساط" && <><section className="acctSummary debtSummary"><span className="acctSummaryLabel">إجمالي المتبقي</span><strong>{formatSAR(debts.reduce((s,d)=>s+Number(d.current_balance_minor),0)/100)}</strong><small>{debts.length===0?"لا توجد التزامات":debts.length===1?"التزام واحد":debts.length===2?"التزامان":`${debts.length} التزامات`}</small><div className="debtTiles"><div><small>هذا الشهر</small><b>{formatSAR(installments.filter(i=>!i.paid_at&&i.due_date>=financialPeriod.start&&i.due_date<=financialPeriod.end).reduce((sum,i)=>sum+Number(i.amount_minor),0)/100)}</b></div><div className={installments.some(i=>!i.paid_at&&i.due_date<riyadhDateKey(new Date()))?"late":""}><small>متأخرة</small><b>{formatSAR(installments.filter(i=>!i.paid_at&&i.due_date<riyadhDateKey(new Date())).reduce((sum,i)=>sum+Number(i.amount_minor),0)/100)}</b></div><div><small>دفعات قادمة</small><b>{installments.filter(i=>!i.paid_at&&i.due_date>=riyadhDateKey(new Date())).length}</b></div></div><div className="acctActions single"><button type="button" className="acctAction" onClick={()=>setDebtForm(!debtForm)}><span>{debtForm?<X size={19}/>:<Plus size={20}/>}</span>{debtForm?"إلغاء":"إضافة التزام"}</button></div></section><section className="panel debtPanel">
      {debtForm&&<form onSubmit={saveDebt} className="debtForm">
        <div className="formIntro"><h3>بيانات القسط</h3><p>ينشأ تصنيف تلقائيًا تحت «الأقساط»، ويرتبط به كل سداد لهذا الالتزام.</p></div>
        <div className="switch"><button type="button" className={debtType==="fixed"?"selected":""} onClick={()=>setDebtType("fixed")}>قسط شهري ثابت</button><button type="button" className={debtType==="variable"?"selected":""} onClick={()=>setDebtType("variable")}>دفعات بمواعيد مختلفة</button></div>
        <label className="formLabel">اسم القسط / الالتزام<input required value={debtName} onChange={e=>setDebtName(e.target.value)} placeholder="مثال: قسط السيارة، تابي، تمارا"/></label><label className="formLabel">تصنيف المصروف عند السداد<select required value={debtCategoryId} onChange={e=>setDebtCategoryId(e.target.value)}><option value="">اختر التصنيف</option>{personalCategories.filter(c=>c.applies_to==="expense"&&(c.parent_id||!personalCategories.some(x=>x.parent_id===c.id))).map(c=><option key={c.id} value={c.id}>{c.parent_id?`${personalCategories.find(p=>p.id===c.parent_id)?.name||""} · ${c.name}`:c.name}</option>)}</select><small style={{color:"var(--muted)"}}>كل قسط يسجل مصروفه تحت التصنيف الذي تختاره هنا.</small></label>
        <label className="formLabel">الجهة (اختياري)<input value={debtProvider} onChange={e=>setDebtProvider(e.target.value)} placeholder="مثال: البنك، تابي، تمارا"/></label>
        {debtType==="fixed"?<div className="formGroup">
          <label className="formLabel">القسط الشهري (ر.س)<input required type="text" inputMode="decimal" min="0.01" step="0.01" value={debtInstallment} onChange={e=>setDebtInstallment(normalizeDigits(e.target.value))} placeholder="1365"/></label>
          <label className="formLabel">أول تاريخ استحقاق<input required type="date" value={debtDueDate} onChange={e=>setDebtDueDate(e.target.value)}/></label>
          <label className="formLabel">عدد الأقساط المتبقية<input required type="text" inputMode="decimal" min="1" max="600" value={debtTotalCount} onChange={e=>setDebtTotalCount(normalizeDigits(e.target.value))}/></label>
          <div className="totalBox"><small>إجمالي المبلغ المتبقي</small><strong>{Number(debtInstallment)>0&&Number(debtTotalCount)>0?formatSAR(Number(debtInstallment)*Number(debtTotalCount)):"—"}</strong><small style={{color:"var(--muted)"}}>القسط الشهري × عدد الأقساط المتبقية</small></div>
        </div>:<div className="formGroup">
          <div className="formIntro"><h4>جدول الدفعات</h4><p>أضف تاريخ ومبلغ كل دفعة. سيُحسب الإجمالي في نهاية الجدول.</p></div>
          {variableRows.map((row,index)=><div key={index} className="formRow">
            <label className="formLabel">تاريخ الدفعة {index+1}<input required type="date" value={row.due_date} onChange={e=>setVariableRows(rows=>rows.map((r,i)=>i===index?{...r,due_date:e.target.value}:r))}/></label>
            <label className="formLabel">مبلغ الدفعة (ر.س)<input required type="text" inputMode="decimal" min="0.01" step="0.01" value={row.amount} onChange={e=>setVariableRows(rows=>rows.map((r,i)=>i===index?{...r,amount:normalizeDigits(e.target.value)}:r))}/></label>
            <button type="button" className="outline" onClick={()=>setVariableRows(rows=>rows.filter((_,i)=>i!==index))} disabled={variableRows.length===1} aria-label="حذف الدفعة"><X size={16}/> حذف الدفعة</button>
          </div>)}
          <button type="button" className="outline" onClick={addVariableRow}><Plus size={16}/> إضافة دفعة</button>
          <div className="totalBox"><small>إجمالي الدفعات</small><strong>{formatSAR(variableRows.reduce((sum,row)=>sum+Math.max(0,Number(row.amount)||0),0))}</strong><small style={{color:"var(--muted)"}}>مجموع مبالغ الدفعات أعلاه</small></div>
        </div>}
        <button className="primary full" type="submit" disabled={busy}>{busy?"جارٍ الحفظ...":"إنشاء القسط وجدول الاستحقاقات"}</button></form>}
      <div className="quickList debtPayFrom"><label className="quickRow"><span className="quickRowLabel">السداد من</span><span className="quickRowValue"><select value={paymentAccountId||(selectedAccountId!=="all"?selectedAccountId:accountId)||""} onChange={e=>setPaymentAccountId(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name} — {formatSAR(a.opening_balance_minor/100+tx.filter(t=>t.accountId===a.id&&t.date<=riyadhDateKey(new Date())).reduce((sum,t)=>sum+(t.kind==="income"?t.amount:-t.amount),0)+transfers.filter(x=>x.to_account_id===a.id).reduce((sum,x)=>sum+Number(x.amount_minor)/100,0)-transfers.filter(x=>x.from_account_id===a.id).reduce((sum,x)=>sum+Number(x.amount_minor)/100,0))}</option>)}</select><ChevronLeft size={16}/></span></label></div>
      {debts.length===0?<p className="empty">ما فيه التزامات مسجلة. أضف القسط الثابت أو خطة تابي/تمارا.</p>:<><h3 className="acctListTitle">التزاماتك</h3><div className="acctList">{debts.map(debt=>{const items=installments.filter(i=>i.debt_id===debt.id).sort((x,y)=>x.due_date.localeCompare(y.due_date));const overdue=items.filter(i=>!i.paid_at&&i.due_date<riyadhDateKey(new Date()));const paid=items.filter(i=>!!i.paid_at).length;const open=expandedDebtId===debt.id;const next=items.find(i=>!i.paid_at);const pct=items.length?Math.round(paid/items.length*100):0;return <article key={debt.id} className={"acctItem debtRowItem"+(open?" open":"")}><button type="button" className="acctRow" aria-expanded={open} onClick={()=>setExpandedDebtId(open?null:debt.id)}><span className={"acctIcon debtIcon"+(overdue.length?" late":"")}><CreditCard size={19}/></span><span className="acctText"><b>{debt.name}{overdue.length>0&&<em className="acctBadge lateBadge">{overdue.length} متأخر</em>}</b><small>{next?<>القادم {displayDate(next.due_date)}</>:"مسدد بالكامل"}</small><span className="debtProgress" aria-label={`${paid} من ${items.length} مسددة`}><i style={{width:`${pct}%`}}/></span></span><span className="debtRight"><strong className="acctBalance">{formatSAR(Number(debt.current_balance_minor)/100)}</strong><small>{paid}/{items.length} مسددة</small></span><ChevronLeft size={18} className="acctChevron"/></button>{open&&<div className="acctDetail"><div className="quickList"><label className="quickRow"><span className="quickRowLabel">التصنيف</span><span className="quickRowValue"><select value={debt.expense_category_id||""} disabled={busy} onChange={e=>void updateDebtCategory(debt,e.target.value)}><option value="">بدون تصنيف</option>{personalCategories.filter(c=>c.applies_to==="expense"&&(c.parent_id||!personalCategories.some(x=>x.parent_id===c.id))).map(c=><option key={c.id} value={c.id}>{c.parent_id?`${personalCategories.find(p=>p.id===c.parent_id)?.name||""} · ${c.name}`:c.name}</option>)}</select><ChevronLeft size={16}/></span></label>{debt.provider&&<div className="quickRow"><span className="quickRowLabel">الجهة</span><span className="quickRowValue">{debt.provider}</span></div>}</div><div className="instList">{items.map(item=>{const status=installmentStatus(item);return <div key={item.id} className="instRow"><span className="instNum">{item.installment_number}</span><span className="instText"><b>{formatSAR(Number(item.amount_minor)/100)}</b><small>{item.paid_at?<>سُدد {displayDate(riyadhDateKey(item.paid_at))}</>:displayDate(item.due_date)}</small></span>{item.paid_at?<button type="button" className="instBtn undo" disabled={busy} onClick={()=>void undoInstallmentPayment(item)}>إلغاء السداد</button>:<><span className={status.className+" instStatus"}>{status.label}</span><button type="button" className="instBtn" disabled={busy} onClick={()=>void markInstallmentPaid(item)}>سداد</button></>}</div>})}</div><div className="acctButtons"><button type="button" className="acctBtn" disabled={busy} onClick={async()=>{const name=await askText("الاسم الجديد للالتزام",debt.name);if(!user||name===null||!name.trim()||name.trim()===debt.name)return;setBusy(true);const result=await supabase.from("debts").update({name:name.trim()}).eq("id",debt.id).eq("user_id",user.id);setBusy(false);if(result.error){setNotice(errorMessage(result.error,"تعذر تعديل اسم الالتزام."));return;}setDebts(items=>items.map(d=>d.id===debt.id?{...d,name:name.trim()}:d));setNotice("تم تعديل اسم الالتزام دون تغيير الأقساط.");}}><Pencil size={15}/> تغيير الاسم</button><button type="button" className="acctBtn danger" disabled={busy} onClick={()=>void deleteDebt(debt)}><Trash2 size={15}/> حذف الالتزام</button></div></div>}</article>})}</div></>}
    </section></>}{active==="التقارير والتحليلات" && <>{monthPicker()}<div className="cards reportsStats"><article className="stat reportIncome"><span>إجمالي الدخل</span><div className="statIcon green"><TrendingUp/></div><strong>{formatSAR(income)}</strong><small>{periodTx.filter(t=>t.kind==="income").length} عملية دخل في هذه الفترة</small></article><article className="stat reportExpense"><span>إجمالي المصروفات</span><div className="statIcon red"><TrendingDown/></div><strong>{formatSAR(expense)}</strong><small>{periodTx.filter(t=>t.kind==="expense").length} عملية مصروف في هذه الفترة</small></article><article className="stat reportNet"><span>المتبقي من الدخل</span><div className="statIcon blue"><Wallet/></div><strong>{formatSAR(income-expense)}</strong><small>يشمل الرصيد المرحّل</small></article></div>
      <div className="reportsGrid">
        <section className="panel reportCard"><div className="reportTitle"><div><h3>توزيع المصروفات</h3><p>تتغير البيانات حسب مستوى التصنيف والفترة المحددة</p></div><span className="reportPill">حسب التصنيف</span></div><div className="switch" style={{marginBottom:16}}><button type="button" className={reportCategoryLevel==="main"?"selected":""} onClick={()=>setReportCategoryLevel("main")}>التصنيفات الرئيسية</button><button type="button" className={reportCategoryLevel==="sub"?"selected":""} onClick={()=>setReportCategoryLevel("sub")}>التصنيفات الفرعية</button></div>
          {expense>0?<div className="donutLayout"><div className="donutChart" style={{background:reportPieGradient}}><div className="donutHole"><small>إجمالي المصروفات</small><strong>{formatSAR(expense)}</strong></div></div><div className="pieLegend">{reportPieItems.map((item,index)=><div className="pieLegendItem" key={item.name}><span className="legendDot" style={{background:["var(--chart-1)","var(--chart-2)","var(--chart-3)","var(--chart-4)","var(--chart-5)","var(--chart-6)"][index%6]}}/><span className="legendName">{item.name}</span><strong>{formatSAR(item.value)}</strong><small>{Math.round(item.value/expense*100)}%</small></div>)}</div></div>:<p className="empty">لا توجد مصروفات مسجلة في هذا الشهر لعرض الرسم.</p>}
        </section>
        <section className="panel reportCard"><div className="reportTitle"><div><h3>الدخل مقابل المصروفات</h3><p>مقارنة آخر 6 أشهر حتى الشهر المحدد</p></div><span className="reportPill">شهري</span></div><div className="barLegend reportLegend"><span><i className="legendDot" style={{background:"var(--green)"}}/> الدخل</span><span><i className="legendDot" style={{background:"var(--red)"}}/> المصروفات</span></div><div className="monthlyBars">{reportMonthlyTrend.map(month=><div className={`monthBarGroup ${month.selected?"selected":""}`} key={month.key}><div className="monthBarValues"><span title={`الدخل ${formatSAR(month.income)}`} style={{height:Math.max(month.income>0?3:0,month.income/reportMaxMonth*130),background:"var(--green)"}}/><span title={`المصروفات ${formatSAR(month.expense)}`} style={{height:Math.max(month.expense>0?3:0,month.expense/reportMaxMonth*130),background:"var(--red)"}}/></div><small>{month.label}</small></div>)}</div><div className="chartNote">الشهر المحدد محاط بإطار؛ اضغط اختيار الشهر بالأعلى لتغيير التحليل.</div></section>
      </div>
      <section className="panel reportCard reportSummary"><div className="reportTitle"><div><h3>ملخص حسب التصنيف</h3><p>تفاصيل العمليات المسجلة خلال الفترة</p></div></div><div className="tableWrap"><table className="reportTable"><thead><tr><th>التصنيف</th><th>عدد العمليات</th><th>الدخل</th><th>المصروفات</th><th>الصافي</th></tr></thead><tbody>{Array.from(new Set(periodTx.map(t=>t.category))).map(cat=>{const rows=periodTx.filter(t=>t.category===cat);const inc=rows.filter(t=>t.kind==="income").reduce((sum,t)=>sum+t.amount,0);const exp=rows.filter(t=>t.kind==="expense").reduce((sum,t)=>sum+t.amount,0);return <tr key={cat}><td>{cat}</td><td>{rows.length}</td><td className="moneyIn">{formatSAR(inc)}</td><td className="moneyOut">{formatSAR(exp)}</td><td>{formatSAR(inc-exp)}</td></tr>})}</tbody></table>{periodTx.length===0&&<p className="empty">لا توجد عمليات في هذه الفترة المالية.</p>}</div></section></>} 
      
      <footer>ميزانيتي © ٢٠٢٦ <span>حفظ سحابي عبر Supabase</span></footer></section>{(active==="نظرة عامة"||active==="العمليات المالية")&&!anySheet&&<button type="button" className="fab" onClick={()=>setModal(true)} aria-label="إضافة عملية"><Plus size={30} strokeWidth={2.4}/></button>}{transferOpen&&<div className="overlay" onClick={()=>setTransferOpen(false)}><section className="modal" onClick={e=>e.stopPropagation()}><div className="modalHead"><div><h2>تحويل بين الحسابات</h2><p>التحويل لا يُحتسب دخلًا أو مصروفًا.</p></div><button className="close" onClick={()=>setTransferOpen(false)}><X/></button></div><form onSubmit={submitTransfer}><label>من حساب<select required value={transferFrom} onChange={e=>setTransferFrom(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>إلى حساب<select required value={transferTo} onChange={e=>setTransferTo(e.target.value)}>{accounts.filter(a=>a.id!==transferFrom).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>المبلغ (ر.س)<input required type="text" inputMode="decimal" min="0.01" step="0.01" value={transferAmount} onChange={e=>setTransferAmount(normalizeDigits(e.target.value))}/></label><label>ملاحظة (اختياري)<input value={transferNote} onChange={e=>setTransferNote(e.target.value)} maxLength={120}/></label><button className="primary" type="submit" disabled={busy||accounts.length<2}>{busy?"جارٍ التحويل...":"تأكيد التحويل"}</button></form></section></div>}{modal&&<div className="overlay" onClick={()=>setModal(false)}><section className="modal quickSheet" role="dialog" aria-modal="true" aria-label="إضافة عملية" onClick={e=>e.stopPropagation()}><div className="quickHead">{quickStep>1?<button type="button" className="quickBack" onClick={()=>{if(quickStep===3)setQuickTransfer(false);setQuickStep(quickStep===3?2:1);}} aria-label="رجوع"><ChevronRight size={22}/><span>رجوع</span></button>:<span className="quickBack" aria-hidden="true"/>}<div className="quickDots" aria-label={`الخطوة ${quickStep} من 3`}>{[1,2,3].map(n=><i key={n} className={n<=quickStep?"on":""}/>)}</div><button type="button" className="close" onClick={()=>setModal(false)} aria-label="إغلاق"><X/></button></div>{quickStep===1&&<form className="quickStep" onSubmit={e=>{e.preventDefault();if(parseNumeric(amount)>0)setQuickStep(2);}}><h2 className="quickTitle">كم المبلغ؟</h2><p className="quickSub">اكتب المبلغ ثم اختر نوع العملية</p><label className="quickAmount"><input autoFocus required type="text" inputMode="decimal" enterKeyHint="next" value={amount} onChange={e=>setAmount(normalizeDigits(e.target.value))} placeholder="0" aria-label="المبلغ"/><span>ر.س</span></label><button className="primary full quickSave" type="submit" disabled={!(parseNumeric(amount)>0)}>التالي</button></form>}{quickStep===2&&<div className="quickStep"><p className="quickSub">{formatSAR(parseNumeric(amount)||0)}</p><h2 className="quickTitle">نوع العملية</h2><div className="quickTypes"><button type="button" className="quickType expense" onClick={()=>{setKind("expense");setIsRefund(false);setQuickTransfer(false);const parents=personalCategories.filter(c=>!c.parent_id&&c.applies_to==="expense");if(!parents.some(c=>c.id===mainCategory)){const d=parents.find(c=>c.name==="متفرقات")||parents[0];if(d){setMainCategory(d.id);const ch=personalCategories.find(c=>c.parent_id===d.id);setCategory(ch?.name||d.name);}}setQuickStep(3);}}><span className="quickTypeIcon"><TrendingDown/></span><span className="quickTypeText"><b>مصروف</b><small>شراء أو دفع فاتورة</small></span><ChevronLeft size={18} className="quickChevron"/></button><button type="button" className="quickType income" onClick={()=>{setKind("income");setIsRefund(false);setQuickTransfer(false);if(!(incomeCategories as readonly string[]).includes(category))setCategory("الراتب");setQuickStep(3);}}><span className="quickTypeIcon"><TrendingUp/></span><span className="quickTypeText"><b>دخل</b><small>راتب أو مبلغ وصلك</small></span><ChevronLeft size={18} className="quickChevron"/></button><button type="button" className="quickType transfer" disabled={accounts.length<2} onClick={()=>{setQuickTransfer(true);setTransferAmount(String(parseNumeric(amount)));setTransferNote("");const from=transferFrom||accounts[0]?.id||"";setTransferFrom(from);if(!transferTo||transferTo===from)setTransferTo(accounts.find(a=>a.id!==from)?.id||"");setQuickStep(3);}}><span className="quickTypeIcon"><ArrowLeftRight/></span><span className="quickTypeText"><b>تحويل</b><small>{accounts.length<2?"يحتاج حسابين على الأقل":"بين حساباتك"}</small></span><ChevronLeft size={18} className="quickChevron"/></button></div></div>}{quickStep===3&&!quickTransfer&&<form className="quickStep" onSubmit={add}><div className="quickSummary"><span className={`quickBadge ${kind}`}>{kind==="income"?"دخل":isRefund?"استرجاع":"مصروف"}</span><strong>{formatSAR(parseNumeric(amount)||0)}</strong></div>{kind==="expense"?<><p className="quickLabel">التصنيف</p><div className="chipGrid">{personalCategories.filter(c=>!c.parent_id&&c.applies_to==="expense").map(c=><button type="button" key={c.id} className={mainCategory===c.id?"chip selected":"chip"} aria-pressed={mainCategory===c.id} onClick={()=>{setMainCategory(c.id);const ch=personalCategories.find(x=>x.parent_id===c.id);setCategory(ch?.name||c.name);}}>{c.name}</button>)}</div>{personalCategories.some(c=>c.parent_id===mainCategory)&&<><p className="quickLabel">التصنيف الفرعي</p><div className="chipGrid">{personalCategories.filter(c=>c.parent_id===mainCategory).map(c=><button type="button" key={c.id} className={category===c.name?"chip selected":"chip"} aria-pressed={category===c.name} onClick={()=>setCategory(c.name)}>{c.name}</button>)}</div></>}</>:<><p className="quickLabel">التصنيف</p><div className="chipGrid">{incomeCategories.map(c=><button type="button" key={c} className={category===c?"chip selected":"chip"} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div></>}<div className="quickList"><label className="quickRow"><span className="quickRowLabel">الحساب</span><span className="quickRowValue"><select required value={transactionAccountId||(selectedAccountId!=="all"?selectedAccountId:accountId)||""} onChange={e=>setTransactionAccountId(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><ChevronLeft size={16}/></span></label><label className="quickRow"><span className="quickRowLabel">ملاحظة</span><span className="quickRowValue"><input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="اختياري" maxLength={200}/></span></label></div>{kind==="expense"&&<label className="checkRow"><input type="checkbox" checked={isRefund} onChange={e=>setIsRefund(e.target.checked)} style={{width:18,height:18}}/><span><b>عملية استرجاع</b><small style={{display:"block",color:"var(--muted)"}}>مبلغ رجع لك من مصروف سابق.</small></span></label>}<button className="primary full quickSave" disabled={busy} type="submit">{busy?"جارٍ الحفظ...":"حفظ العملية"}</button></form>}{quickStep===3&&quickTransfer&&<form className="quickStep" onSubmit={submitTransfer}><div className="quickSummary"><span className="quickBadge transfer">تحويل</span><strong>{formatSAR(parseNumeric(amount)||0)}</strong></div><p className="quickHint">التحويل بين حساباتك لا يُحتسب دخلًا ولا مصروفًا.</p><div className="quickList"><label className="quickRow"><span className="quickRowLabel">من</span><span className="quickRowValue"><select required value={transferFrom} onChange={e=>{const v=e.target.value;setTransferFrom(v);if(v===transferTo)setTransferTo(accounts.find(a=>a.id!==v)?.id||"");}}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><ChevronLeft size={16}/></span></label><label className="quickRow"><span className="quickRowLabel">إلى</span><span className="quickRowValue"><select required value={transferTo} onChange={e=>setTransferTo(e.target.value)}>{accounts.filter(a=>a.id!==transferFrom).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><ChevronLeft size={16}/></span></label><label className="quickRow"><span className="quickRowLabel">ملاحظة</span><span className="quickRowValue"><input value={transferNote} onChange={e=>setTransferNote(e.target.value)} placeholder="اختياري" maxLength={120}/></span></label></div><button className="primary full quickSave" type="submit" disabled={busy||accounts.length<2}>{busy?"جارٍ التحويل...":"تأكيد التحويل"}</button></form>}</section></div>}{dialog&&<div className="overlay dialogOverlay" onClick={()=>closeDialog(dialog.kind==="confirm"?false:null)}><section className="modal dialogSheet" role="alertdialog" aria-modal="true" aria-label={dialog.message} onClick={e=>e.stopPropagation()}><form onSubmit={e=>{e.preventDefault();closeDialog(dialog.kind==="confirm"?true:dialog.value);}}><p className="dialogMessage">{dialog.message}</p>{dialog.kind==="text"&&<input autoFocus inputMode={dialog.numeric?"decimal":undefined} value={dialog.value} onChange={e=>{const value=dialog.numeric?normalizeDigits(e.target.value):e.target.value;setDialog(d=>d&&{...d,value});}}/>}<div className="dialogActions"><button type="button" className="outline" onClick={()=>closeDialog(dialog.kind==="confirm"?false:null)}>إلغاء</button><button type="submit" className={dialog.danger?"primary dangerButton":"primary"}>{dialog.kind==="confirm"?"تأكيد":"حفظ"}</button></div></form></section></div>}</main>;
}
