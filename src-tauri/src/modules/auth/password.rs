//! تجزئة الباسورد بـ Argon2id وتوليد مفتاح الاستعادة.

use rand_core::{OsRng, RngCore};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::{Algorithm, Argon2, Params, Version};

use crate::app_core::error::AppError;

fn hasher() -> Argon2<'static> {
    // توصية OWASP: 19 MiB، تكرارين، مسار واحد.
    let params = Params::new(19 * 1024, 2, 1, None).expect("معاملات Argon2 صحيحة");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

pub fn hash(secret: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    hasher()
        .hash_password(secret.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Internal(format!("تعذر تجزئة الباسورد: {e}")))
}

pub fn verify(secret: &str, stored: &str) -> bool {
    match PasswordHash::new(stored) {
        Ok(parsed) => hasher().verify_password(secret.as_bytes(), &parsed).is_ok(),
        Err(_) => false,
    }
}

/// تجزئة وهمية لتساوي زمن الرد حين لا يوجد المستخدم.
pub fn dummy_verify(secret: &str) {
    static DUMMY: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    let stored = DUMMY.get_or_init(|| hash("dummy-password-for-timing").unwrap_or_default());
    let _ = verify(secret, stored);
}

/// كلمات مرور شائعة جدًا تمر من فحص الطول لكنها سهلة التخمين بشكل خطير
/// (قوائم تسريبات كلمات المرور الشهيرة دائمًا تجرّبها أولًا).
const COMMON_PASSWORDS: &[&str] = &[
    "password", "password1", "password12", "password123", "12345678", "123456789",
    "1234567890", "qwertyui", "qwertyuiop", "letmein1", "letmein12", "admin1234",
    "welcome1", "welcome12", "iloveyou1", "trustno1", "changeme1", "passw0rd",
    "123123123", "abcd1234", "qazwsx123", "p@ssw0rd", "p@ssword", "11111111",
    "00000000", "zxcvbnm1", "asdfghjk",
];

/// تسلسل تصاعدي أو تنازلي صرف في ترميز الحروف (مثل "abcdefgh" أو "87654321").
fn is_sequential_run(s: &str) -> bool {
    let chars: Vec<char> = s.chars().collect();
    if chars.len() < 4 {
        return false;
    }
    let ascending = chars.windows(2).all(|w| (w[1] as i32) - (w[0] as i32) == 1);
    let descending = chars.windows(2).all(|w| (w[0] as i32) - (w[1] as i32) == 1);
    ascending || descending
}

pub fn validate_password(password: &str, username: &str, min_len: usize) -> Result<(), AppError> {
    let bad = |m: String| Err(AppError::Validation(m));
    if password.chars().count() < min_len {
        return bad(format!("الباسورد لا يقل عن {min_len} أحرف"));
    }
    if password.chars().count() > 128 {
        return bad("الباسورد أطول من الحد المسموح".into());
    }
    if password.trim().is_empty() || password.trim() != password {
        return bad("الباسورد لا يبدأ أو ينتهي بمسافة".into());
    }
    if password.to_lowercase() == username.to_lowercase() {
        return bad("الباسورد لا يطابق اسم المستخدم".into());
    }
    let first = password.chars().next().unwrap_or(' ');
    if password.chars().all(|c| c == first) {
        return bad("الباسورد سهل التخمين".into());
    }
    let normalized = password.to_lowercase();
    if COMMON_PASSWORDS.contains(&normalized.as_str()) || is_sequential_run(&normalized) {
        return bad("الباسورد شائع جدًا وسهل التخمين، اختر باسورد أقوى".into());
    }
    Ok(())
}

pub fn validate_pin(pin: &str) -> Result<(), AppError> {
    let ok = (4..=6).contains(&pin.len()) && pin.chars().all(|c| c.is_ascii_digit());
    if !ok {
        return Err(AppError::Validation("الـ PIN من 4 إلى 6 أرقام".into()));
    }
    let first = pin.chars().next().unwrap_or('0');
    if pin.chars().all(|c| c == first) || "0123456789".contains(pin) || "9876543210".contains(pin) {
        return Err(AppError::Validation("الـ PIN سهل التخمين".into()));
    }
    Ok(())
}

const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// مفتاح استعادة من 24 حرفًا (120 بت) في مجموعات من 4.
pub fn new_recovery_key() -> String {
    let mut bytes = [0u8; 24];
    OsRng.fill_bytes(&mut bytes);
    let chars: Vec<char> = bytes.iter().map(|b| ALPHABET[(*b as usize) % ALPHABET.len()] as char).collect();
    chars.chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}

pub fn normalize_key(key: &str) -> String {
    key.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase()
}
