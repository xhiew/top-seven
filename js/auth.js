// Facade đăng nhập: chọn cơ chế theo BACKEND. Chữ ký các hàm giống nhau ở cả hai
// backend nên view không phải phân nhánh.
//   "supabase" → js/auth-sb.js  (Supabase Auth, username + PIN 6 số làm password)
//   "json"     → js/auth-pin.js (PIN 4 số, hash FNV trong data.json)
import { BACKEND } from "./config.js";
import * as sup from "./auth-sb.js";
import * as pin from "./auth-pin.js";

const a = BACKEND === "supabase" ? sup : pin;

export const DEFAULT_NEW_PIN = a.DEFAULT_NEW_PIN;
export const hashPin = a.hashPin;
export const hasAccount = a.hasAccount;
export const usesCustomPin = a.usesCustomPin;
export const checkPin = a.checkPin;
export const user = a.user;
export const isAdmin = a.isAdmin;
export const myPid = a.myPid;
export const canEditPlayer = a.canEditPlayer;
export const saveSession = a.saveSession;
export const login = a.login;             // async → trả Promise<boolean>
export const logout = a.logout;           // async
export const defaultPinFor = a.defaultPinFor;
export const canResetPin = a.canResetPin;
export const pinStatus = a.pinStatus;     // trả HTML đã an toàn (chỉ username/PIN mặc định)
export const changePin = a.changePin;     // async, throw Error tiếng Việt khi lỗi
export const adminSetPin = a.adminSetPin; // async, trả về PIN mới
export const myPinHint = a.myPinHint;
