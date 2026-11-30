import { useEffect, useRef, useState } from "react";
import { CircleCheck, Mail } from "lucide-react";
import { Brand, Field } from "../../../shared/ui";

// This is a local visual preview. It deliberately performs no API requests,
// sends no email and never saves the entered password or a reset token.
export default function PasswordRecovery({ initialEmail = "", onBack }) {
  const [step, setStep] = useState("request");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const card = useRef(null);

  useEffect(() => { card.current?.querySelector("[data-autofocus]")?.focus(); }, [step]);

  function navigate(next) {
    setError("");
    setNotice("");
    setPassword("");
    setConfirm("");
    setStep(next);
  }
  function send(event) {
    event.preventDefault();
    setEmail(email.trim());
    navigate("check");
  }
  function save(event) {
    event.preventDefault();
    if (password.length < 8) { setError("Пароль має містити щонайменше 8 символів."); return; }
    if (password !== confirm) { setError("Паролі не збігаються. Перевірте повторний пароль."); return; }
    navigate("complete");
  }
  const back = () => { setPassword(""); setConfirm(""); onBack(email.trim()); };

  return (
    <main className="login-page recovery-page">
      <div className="recovery-layout">
        <section ref={card} className={`login-card recovery-card recovery-${step}`} aria-labelledby="recovery-title">
          {["request", "new"].includes(step) && <><Brand large /><span className="admin-label">Панель адміністратора</span></>}
          {step === "request" && <>
            <h1 id="recovery-title">Відновлення пароля</h1>
            <p className="recovery-copy">Вкажіть робочий email. Ми надішлемо посилання для нового пароля.</p>
            <form onSubmit={send} className="recovery-form">
              <Field label="Email"><input data-autofocus type="email" autoComplete="email" required maxLength={254}
                placeholder="i.melnyk@warego.ua" value={email} onChange={event => setEmail(event.target.value)} onBlur={() => setEmail(value => value.trim())} /></Field>
              <button className="button primary">Надіслати посилання</button>
            </form>
            <button type="button" className="text-button recovery-back" onClick={back}>Назад до входу</button>
          </>}
          {step === "check" && <>
            <span className="recovery-symbol"><Mail size={24} strokeWidth={1.8} /></span>
            <h1 id="recovery-title" tabIndex={-1} data-autofocus>Перевірте пошту</h1>
            <p className="recovery-copy">Якщо такий акаунт є, ми надіслали посилання на <strong>{email}</strong>. Воно діє 30 хвилин.</p>
            <button type="button" className="button primary" onClick={back}>Повернутися до входу</button>
            <button type="button" className="text-button recovery-back" onClick={() => setNotice("Демонстраційний лист підготовлено повторно.")}>Надіслати ще раз</button>
            {notice && <p className="recovery-notice" role="status">{notice}</p>}
          </>}
          {step === "letter" && <>
            <Brand />
            <h1 id="recovery-title" tabIndex={-1} data-autofocus>Відновлення пароля</h1>
            <p className="recovery-greeting">Ви попросили новий пароль до WareGo.</p>
            <button type="button" className="button primary" onClick={() => navigate("new")}>Встановити новий пароль</button>
            <p className="recovery-copy">Якщо це були не ви, просто проігноруйте лист. Посилання діє 30 хвилин.</p>
          </>}
          {step === "new" && <>
            <h1 id="recovery-title">Новий пароль</h1>
            <p className="recovery-copy">для {email}</p>
            <form className="recovery-form" onSubmit={save}>
              <Field label="Новий пароль"><input data-autofocus type="password" autoComplete="new-password" required minLength={8}
                aria-describedby="password-hint" value={password} onChange={event => { setPassword(event.target.value); setError(""); }} /></Field>
              <small id="password-hint">Щонайменше 8 символів</small>
              <Field label="Повторіть пароль"><input type="password" autoComplete="new-password" required minLength={8} aria-invalid={!!error}
                aria-describedby={error ? "recovery-error" : undefined} value={confirm} onChange={event => { setConfirm(event.target.value); setError(""); }} /></Field>
              {error && <div id="recovery-error" className="form-error" role="alert">{error}</div>}
              <button className="button primary">Зберегти пароль</button>
            </form>
            <button type="button" className="text-button recovery-back" onClick={back}>Назад до входу</button>
          </>}
          {step === "complete" && <>
            <span className="recovery-symbol"><CircleCheck size={28} strokeWidth={1.8} /></span>
            <h1 id="recovery-title" tabIndex={-1} data-autofocus>Готово</h1>
            <p className="recovery-copy">Демонстрацію відновлення завершено. Пароль облікового запису не змінювався.</p>
            <button type="button" className="button primary" onClick={back}>Повернутися до входу</button>
          </>}
        </section>
        <aside className="recovery-demo" aria-label="Демонстраційний режим">
          <span>Демонстраційний режим · листи не надсилаються</span>
          {step === "check" && <button type="button" className="text-button" onClick={() => navigate("letter")}>Переглянути приклад листа</button>}
          {step === "letter" && <button type="button" className="text-button" onClick={() => navigate("check")}>Назад до підтвердження</button>}
        </aside>
      </div>
    </main>
  );
}
