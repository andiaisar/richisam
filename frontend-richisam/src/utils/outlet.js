// Nama outlet bisa mengandung "ck" seperti pada "Chicken".
export function isCentralKitchenStaff(user) {
  return user?.role === 'ADMIN_GUDANG' ||
    (user?.role === 'STAF_CABANG' && user.outlet_tipe === 'PUSAT');
}
