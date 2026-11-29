const WIB = 7 * 60 * 60 * 1000
function mapSession(s) {
  return {
    id: s.id, organizerId: s.organizer_id, title: s.title, food: s.food, address: s.address,
    lat: s.lat, lng: s.lng, date: s.date, time: s.time, status: s.status.toLowerCase(),
    totalPortions: s.total_portions, qrQuota: s.qr_quota, walkinQuota: s.walkin_quota,
    qrClaimed: s.qr_claimed, qrRedeemed: s.qr_redeemed, walkinServed: s.walkin_served,
    createdAt: s.created_at
  }
}
function sessionStartMs(dateStr, timeStr) {
  return new Date(`${dateStr}T${timeStr || '18:00'}:00+07:00`).getTime() - WIB
}
export { mapSession, sessionStartMs }
