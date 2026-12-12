import { useEffect, useState } from 'react';
import { cached } from './client';

// useApi('/api/materials/MAT-007/series') → { data, meta, error, loading }. path null = no pide nada.
export function useApi(path, params) {
  const key = path ? path + JSON.stringify(params ?? {}) : null;
  const [state, setState] = useState({ key: null, data: null, meta: null, error: null });
  useEffect(() => {
    if (!path) return undefined;
    let alive = true;
    cached(path, params).then(
      (r) => alive && setState({ key, data: r.data, meta: r.meta, error: null }),
      (e) => alive && setState({ key, data: null, meta: null, error: e }),
    );
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = state.key === key;
  return {
    data: fresh ? state.data : null,
    meta: fresh ? state.meta : null,
    error: fresh ? state.error : null,
    loading: !!path && !fresh,
  };
}
