// Roles are defined from the file sender's point of view.
// A future BLE bridge can carry the same group text and feedback objects.
export const links = Object.freeze({
  cooperative: {label:'扫码协同', wire:'Q4', unit:120, max:15, medium:'qr', returnPath:'sound', available:true},
  talk: {label:'声波协同', wire:'Q5', unit:60, max:4, medium:'sound', returnPath:'sound', available:true},
  ble: {label:'BLE 广播', medium:'ble', returnPath:null, available:false}
})
export function chooseLink(id) {
  const link=links[id]
  if (!link?.available) throw Error('此通道尚未接入')
  return link
}
