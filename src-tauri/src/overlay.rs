//! 窗口层级控制。
//!
//! - mac：把宠物窗口原地改类为 ivar-free 的 NSPanel 子类（NonactivatingPanel 风格 +
//!   isFloatingPanel + hidesOnDeactivate=false + canBecomeKeyWindow=YES），配
//!   `CanJoinAllSpaces | FullScreenAuxiliary` + `NSScreenSaverWindowLevel`(1000)。
//!   依据 cc-autobahn D43 的 Sonoma+ 实机排查：普通 NSWindow 即使标志全对也无法
//!   在全屏 Space 渲染，运行时类必须是 NSPanel 才可放行；该组合在真机全屏 Space
//!   验证通过。NSWindow 的层级操作不是线程安全的，统一经 run_on_main_thread 派发
//!   （后台线程调用会在 _NSWMWindowCoordinator 上 SIGTRAP）。
//!   看护线程每 2s 重放一次 level/collectionBehavior/orderFrontRegardless——
//!   macOS 在 Space 切换时会丢 FullScreenAuxiliary，需要周期性补设。
//! - Windows：topmost 看护线程——topmost band 内部仍有先后，全屏浏览器可能挤到我们
//!   前面，每秒校验一次 Z 序，不对才重设 HWND_TOPMOST

use tauri::{AppHandle, Manager};

pub fn apply_always_on_top(app: &AppHandle, on_top: bool) {
    if let Some(w) = app.get_webview_window("pet") {
        let _ = w.set_always_on_top(on_top);
    }
    #[cfg(target_os = "macos")]
    run_overlay_on_main(app.clone(), on_top);
}

/// 右键菜单打开标志：菜单窗口层级(101)低于宠物(1000)，菜单期间看护线程等
/// 一切层级重放必须跳过，否则菜单弹出后 2s 内会被重新压回宠物下方。
#[cfg(target_os = "macos")]
static MENU_OPEN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// NSWindow 的 setLevel/setCollectionBehavior/orderFrontRegardless 都不是线程安全的
/// （后台线程调用会在 _NSWMWindowCoordinator 上 SIGTRAP，2026-12-22 崩溃报告实锤），
/// 统一派发到主线程执行。
#[cfg(target_os = "macos")]
fn run_overlay_on_main(app: AppHandle, on_top: bool) {
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        // 菜单打开期间不重放层级（闭合里二次检查，挡掉排队竞态）
        if MENU_OPEN.load(std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        if let Some(w) = app2.get_webview_window("pet") {
            apply_mac_overlay(&w, on_top);
        }
    });
}

#[cfg(target_os = "macos")]
extern "C" fn pet_panel_can_become_key(
    _obj: &objc2::runtime::AnyObject,
    _sel: objc2::runtime::Sel,
) -> objc2::runtime::Bool {
    objc2::runtime::Bool::YES
}

#[cfg(target_os = "macos")]
fn apply_mac_overlay(window: &tauri::WebviewWindow, on_top: bool) {
    use objc2::ffi::{object_getClassName, object_setClass};
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject, ClassBuilder};
    use objc2::sel;

    let Ok(ptr) = window.ns_window() else {
        return;
    };
    if ptr.is_null() {
        return;
    }

    // Sonoma+ 实测：普通 NSWindow（tao/Tauri 创建）即使标志全对也无法在全屏 Space
    // 渲染（cc-autobahn D43：可验证的区分点是窗口运行时类必须是 NSPanel）。
    // 这里把窗口对象原地改类为 ivar-free 的 NSPanel 子类（仅覆盖 canBecomeKeyWindow
    // = YES，让聊天输入可以成为 key 而不激活应用、不抢全屏 app 的 frontmost）。
    static PANEL_CLASS: std::sync::OnceLock<Option<&'static AnyClass>> = std::sync::OnceLock::new();
    let panel_class = PANEL_CLASS.get_or_init(|| {
        let nspanel = AnyClass::get(c"NSPanel")?;
        let mut builder = ClassBuilder::new(c"PetFloatingPanel", nspanel)?;
        unsafe {
            // 类型用占位符让编译器推断：显式写 &AnyObject 会触发 HRTB 生命周期推断问题
            let can_become_key: extern "C" fn(_, _) -> _ = pet_panel_can_become_key;
            builder.add_method(sel!(canBecomeKeyWindow), can_become_key);
        }
        Some(builder.register())
    });
    let Some(panel_class) = *panel_class else {
        return;
    };

    unsafe {
        let obj: *mut AnyObject = ptr as *mut AnyObject;
        let win: &AnyObject = &*obj;
        let current_name = std::ffi::CStr::from_ptr(object_getClassName(win));
        if current_name.to_bytes() != b"PetFloatingPanel" {
            object_setClass(obj, panel_class);
            // 非激活面板：点击宠物/聊天输入不抢全屏 app 的 active 状态
            let style: u64 = msg_send![win, styleMask];
            let _: () = msg_send![win, setStyleMask: style | (1 << 7)]; // NSNonactivatingPanelMask
            // 浮动面板：AppKit/WindowServer 对全屏 Space 的放行判定依据之一
            let _: () = msg_send![win, setFloatingPanel: true];
            // NSPanel 默认失焦即隐藏——桌宠必须常驻，关掉
            let _: () = msg_send![win, setHidesOnDeactivate: false];
        }

        // NSScreenSaverWindowLevel(1000)：cc-autobahn D43 实机验证过的全屏配方
        let level: i64 = if on_top { 1000 } else { 0 };
        let _: () = msg_send![win, setLevel: level];
        // CanJoinAllSpaces | FullScreenAuxiliary
        let behavior: u64 = if on_top { (1 << 0) | (1 << 8) } else { 0 };
        let _: () = msg_send![win, setCollectionBehavior: behavior];
        if on_top {
            let _: () = msg_send![win, orderFrontRegardless];
        }
    }
}

#[cfg(target_os = "macos")]
pub fn spawn_topmost_watcher(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(2));
        // 仅在置顶开启时看护
        let on_top = app
            .try_state::<crate::config::Store>()
            .map(|s| s.get().always_on_top)
            .unwrap_or(false);
        if !on_top {
            continue;
        }
        run_overlay_on_main(app.clone(), true);
    });
}

/// 右键菜单弹出期间的层级降级守卫。
/// 宠物窗口在 NSScreenSaverWindowLevel(1000)，高于 NSMenu 弹窗的 NSPopUpMenuWindowLevel(101)——
/// 不降级的话菜单会被宠物窗口挡住。创建时降到 0（菜单正常显示），Drop 时恢复。
/// 仅 macOS；Windows 菜单是 HWND 体系不受窗口层级影响。
#[cfg(target_os = "macos")]
pub struct MenuLevelGuard(AppHandle);

#[cfg(target_os = "macos")]
impl MenuLevelGuard {
    pub fn lower(app: &AppHandle) -> Option<Self> {
        let w = app.get_webview_window("pet")?;
        let ptr = w.ns_window().ok()?;
        if ptr.is_null() {
            return None;
        }
        // 先立标志再降级：菜单打开期间看护线程/其他重放路径一律跳过层级提升
        MENU_OPEN.store(true, std::sync::atomic::Ordering::SeqCst);
        unsafe {
            use objc2::msg_send;
            use objc2::runtime::AnyObject;
            let win: &AnyObject = &*(ptr as *const AnyObject);
            let _: () = msg_send![win, setLevel: 0i64];
        }
        Some(Self(app.clone()))
    }
}

#[cfg(target_os = "macos")]
impl Drop for MenuLevelGuard {
    fn drop(&mut self) {
        // 先清标志再恢复：清标志后主线程闭包的二次检查即放行，apply 会执行
        MENU_OPEN.store(false, std::sync::atomic::Ordering::SeqCst);
        // 经主线程派发恢复 level 1000 + 全屏标志（与看护线程同一条路径）
        apply_always_on_top(&self.0, true);
    }
}

#[cfg(target_os = "windows")]
pub fn spawn_topmost_watcher(app: AppHandle) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindow, GetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE,
        GW_HWNDPREV, HWND_TOPMOST, SET_WINDOW_POS_FLAGS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        WS_EX_TOPMOST,
    };

    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(1));

        // 仅在置顶开启时看护
        let on_top = app
            .try_state::<crate::config::Store>()
            .map(|s| s.get().always_on_top)
            .unwrap_or(false);
        if !on_top {
            continue;
        }
        let Some(w) = app.get_webview_window("pet") else {
            continue;
        };
        let Ok(h) = w.hwnd() else {
            continue;
        };
        let hwnd = HWND(h.0);

        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() || fg.0 == hwnd.0 {
                continue;
            }
            // 自己不在 topmost band → 直接重设
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let topmost = WS_EX_TOPMOST.0 as isize;
            if ex & topmost == 0 || !window_is_above(fg, hwnd) {
                let flags: SET_WINDOW_POS_FLAGS = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
                let _ = SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags);
            }
        }
    });

    /// 从前台窗口沿 Z 序向上走，若先遇到我们的窗口 → 我们在前台之上；
    /// 若先遇到非 topmost 窗口 → 越出 topmost band，视为被压住
    unsafe fn window_is_above(fg: HWND, hwnd: HWND) -> bool {
        let mut cur = match GetWindow(fg, GW_HWNDPREV) {
            Ok(h) => h,
            Err(_) => return false,
        };
        let topmost = WS_EX_TOPMOST.0 as isize;
        for _ in 0..64 {
            if cur.0.is_null() {
                return false;
            }
            if cur.0 == hwnd.0 {
                return true;
            }
            let ex = GetWindowLongPtrW(cur, GWL_EXSTYLE);
            if ex & topmost == 0 {
                return false;
            }
            cur = match GetWindow(cur, GW_HWNDPREV) {
                Ok(h) => h,
                Err(_) => return false,
            };
        }
        false
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn spawn_topmost_watcher(_app: AppHandle) {}
