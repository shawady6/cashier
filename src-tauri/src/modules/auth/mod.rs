//! المستخدمون والأدوار والصلاحيات وسجل التدقيق (المرحلة 6.2).
//! كل القرارات هنا في Rust؛ الواجهة تعرض فقط.

pub mod audit;
pub mod password;
pub mod perms;
pub mod prefs;
pub mod session;
mod users;

pub use session::{now_secs, Actor, SessionInfo, SessionStore};
pub use users::*;

#[cfg(test)]
mod tests;
