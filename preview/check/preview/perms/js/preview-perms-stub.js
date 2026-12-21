// Stub the room RPCs so the room UI renders without the room-perms SQL being applied.
window.__roomCalls = [];
if (!window.__roomStub) {
  window.__roomStub = true;
  const MEMBERS = [
    { key: 'k-me', name: 'أنا', role: 'member', can_mic: true, can_chat: true, can_vn: true, can_cam: false },
    { key: 'k-sara', name: 'سارة', role: 'mod', can_mic: false, can_chat: true, can_vn: true, can_cam: false },
    { key: 'k-omar', name: 'عمر', role: 'member', can_mic: true, can_chat: false, can_vn: false, can_cam: false }
  ];
  const J = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { 'content-type': 'application/json' } });
  const orig = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const m = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m) {
      const fn = m[1];
      let args = {};
      try { args = JSON.parse((init && init.body) || '{}'); } catch { /* ignore */ }
      window.__roomCalls.push({ fn, args });
      if (fn === 'room_token') return J('stub-room-token');
      if (fn === 'room_join') return J({ ok: true, slug: 'demo', name: 'غرفة التجربة', is_public: true, my_key: 'k-me', host_key: 'k-me', role: 'owner', owner_id: 'me', members: MEMBERS });
      if (fn === 'room_perms_get') return J({ room: 'demo', host_key: 'k-me', perms: MEMBERS.map((x) => ({ member_key: x.key, can_mic: x.can_mic, can_cam: x.can_cam, can_chat: x.can_chat, can_vn: x.can_vn, role: x.role })) });
      if (fn === 'room_set_perm' || fn === 'room_set_perm_all' || fn === 'room_set_role') return J({ ok: true });
      if (fn === 'room_heartbeat') return J({ closed: false, members: MEMBERS });
      if (fn === 'room_leave') return J({ ok: true });
      return J({ ok: true });
    }
    return orig(input, init);
  };
}
