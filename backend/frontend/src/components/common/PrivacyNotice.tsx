import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRIVACY_POLICY } from '@/content/privacyNotice';

interface PrivacyNoticeProps {
  openInitially?: boolean;
}

export function PrivacyNotice({ openInitially = false }: PrivacyNoticeProps) {
  // El aviso debe mostrarse en cada entrada al kiosco. No se persiste la
  // aceptación en el navegador para que otra persona no herede la decisión.
  const [acknowledged, setAcknowledged] = useState(false);
  const [isOpen, setIsOpen] = useState(openInitially);

  useEffect(() => {
    if (!openInitially || acknowledged) return;
    setIsOpen(true);
  }, [openInitially, acknowledged]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const acknowledge = () => {
    setAcknowledged(true);
    setIsOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="text-xs text-slate-600 underline underline-offset-2 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300"
      >
        Privacidad y datos personales
      </button>
      {isOpen ? createPortal(
        <div className="fixed inset-0 z-[9999] grid place-items-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="privacy-title"
            className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:max-h-[calc(100dvh-3rem)]"
          >
            <header className="border-b border-slate-200 px-5 py-4 dark:border-slate-700 sm:px-7">
              <h2 id="privacy-title" className="mt-1 text-xl font-bold text-slate-950 dark:text-white">Aviso de privacidad de RIGO</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{PRIVACY_POLICY.institution}</p>
            </header>

            <div className="overflow-y-auto px-5 py-4 sm:px-7">
              <div className="space-y-4">
                {PRIVACY_POLICY.sections.map((section) => (
                  <section key={section.title}>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{section.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">{section.body}</p>
                  </section>
                ))}
              </div>
            </div>

            <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-950 sm:flex-row sm:items-center sm:justify-between sm:px-7">
              {acknowledged ? (
                <button type="button" onClick={() => setIsOpen(false)} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800">
                  Cerrar
                </button>
              ) : <span className="text-xs text-slate-500 dark:text-slate-400">Continuar confirma que viste el aviso; no autoriza usos adicionales.</span>}
              <button type="button" onClick={acknowledge} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
                {acknowledged ? 'Entendido' : 'He leído el aviso y continuar'}
              </button>
            </footer>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
