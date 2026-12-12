import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const VISIT_DOC_PATH = 'site_metrics/visits';
const VISIT_SESSION_KEY = 'mdps_visit_recorded_v1';

let visitRecordedInMemory = false;

function hasRecordedVisitInSession(): boolean {
  if (visitRecordedInMemory) return true;
  try {
    return window.sessionStorage.getItem(VISIT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markVisitRecordedInSession(): void {
  visitRecordedInMemory = true;
  try {
    window.sessionStorage.setItem(VISIT_SESSION_KEY, '1');
  } catch {
    // Ignore storage restriction in sandboxed environments
  }
}

export function VisitCounter() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    const visitDocRef = doc(db, 'site_metrics', 'visits');

    const unsubscribe = onSnapshot(
      visitDocRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (typeof data.count === 'number' && Number.isFinite(data.count)) {
            setCount(data.count);
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, VISIT_DOC_PATH);
      },
    );

    if (!hasRecordedVisitInSession()) {
      visitRecordedInMemory = true;

      void runTransaction(db, async (tx) => {
        const snapshot = await tx.get(visitDocRef);
        if (!snapshot.exists()) {
          tx.set(visitDocRef, {
            count: 1,
            updatedAt: serverTimestamp(),
          });
          return 1;
        }

        const existingCount = snapshot.data().count;
        const safeCount =
          typeof existingCount === 'number' && Number.isInteger(existingCount) && existingCount >= 1
            ? existingCount
            : 1;
        const nextCount = safeCount + 1;

        tx.update(visitDocRef, {
          count: nextCount,
          updatedAt: serverTimestamp(),
        });
        return nextCount;
      })
        .then(() => {
          markVisitRecordedInSession();
        })
        .catch((error: unknown) => {
          visitRecordedInMemory = false;
          handleFirestoreError(error, OperationType.WRITE, VISIT_DOC_PATH);
        });
    }

    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <span
      className="inline-flex items-center gap-1 text-slate-500 whitespace-nowrap"
      title="Contador acumulado de visitas"
    >
      <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
      <span>Visitas:</span>
      <span className="font-mono font-medium tabular-nums text-slate-700">
        {count !== null ? count.toLocaleString('es-MX') : '—'}
      </span>
    </span>
  );
}
