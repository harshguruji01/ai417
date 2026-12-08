// AI 417 Official Live-Sync Engine
// Merges static data/catalog.json with real-time Supabase (ai417_portal_state), BroadcastChannel, and localStorage overrides.
(function (global) {
  const SUPABASE_URL = 'https://wumdbpyhpblvgjttsbpv.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_xLqKY9N62MXb6ELG-5trig_RlJs_n-l';
  const OVERRIDE_KEY = 'ai417_portal_override_v1';
  const CHANNEL_NAME = 'ai417_portal_sync_v1';

  function getBasePrefix() {
    const path = window.location.pathname;
    if (path.includes('/pages/') || path.includes('/admin/')) {
      return '../';
    }
    return './';
  }

  let supabaseClient = null;
  function getSupabase() {
    if (!supabaseClient && global.supabase && typeof global.supabase.createClient === 'function') {
      supabaseClient = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    return supabaseClient;
  }

  async function fetchBaseCatalog() {
    const prefix = getBasePrefix();
    const res = await fetch(prefix + 'data/catalog.json?v=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to load catalog.json');
    return await res.json();
  }

  async function fetchRemoteState() {
    try {
      const url = `${SUPABASE_URL}/rest/v1/ai417_portal_state?id=eq.main&select=payload,updated_at`;
      const res = await fetch(url, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        },
        cache: 'no-store'
      });
      if (!res.ok) return null;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows[0].payload) {
        try {
          localStorage.setItem(OVERRIDE_KEY, JSON.stringify(rows[0].payload));
        } catch (_) {}
        return rows[0].payload;
      }
    } catch (_) {}
    return null;
  }

  function getLocalOverride() {
    try {
      const raw = localStorage.getItem(OVERRIDE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  async function loadCatalog() {
    const [base, remote] = await Promise.all([
      fetchBaseCatalog().catch(() => null),
      fetchRemoteState()
    ]);
    if (remote) return remote;
    const local = getLocalOverride();
    if (local) return local;
    return base || { site: {}, sections: [] };
  }

  function subscribeLiveUpdates(onUpdate) {
    if (typeof onUpdate !== 'function') return;

    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (ev) => {
        if (ev && ev.data && ev.data.type === 'PORTAL_UPDATED' && ev.data.payload) {
          try {
            localStorage.setItem(OVERRIDE_KEY, JSON.stringify(ev.data.payload));
          } catch (_) {}
          onUpdate(ev.data.payload);
        }
      };
    }

    window.addEventListener('storage', (ev) => {
      if (ev.key === OVERRIDE_KEY && ev.newValue) {
        try {
          onUpdate(JSON.parse(ev.newValue));
        } catch (_) {}
      }
    });

    const sb = getSupabase();
    if (sb) {
      try {
        sb.channel('ai417_portal_realtime')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'ai417_portal_state', filter: 'id=eq.main' },
            (payload) => {
              const next = payload && payload.new && payload.new.payload;
              if (next) {
                try {
                  localStorage.setItem(OVERRIDE_KEY, JSON.stringify(next));
                } catch (_) {}
                onUpdate(next);
              }
            }
          )
          .subscribe();
      } catch (_) {}
    }
  }

  function broadcastLocalUpdate(payload) {
    try {
      localStorage.setItem(OVERRIDE_KEY, JSON.stringify(payload));
    } catch (_) {}
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.postMessage({ type: 'PORTAL_UPDATED', payload });
      bc.close();
    }
  }

  global.AI417Sync = {
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    OVERRIDE_KEY,
    getBasePrefix,
    getSupabase,
    fetchBaseCatalog,
    loadCatalog,
    subscribeLiveUpdates,
    broadcastLocalUpdate
  };
})(window);
