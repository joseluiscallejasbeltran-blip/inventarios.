/* capture/state.js
   Holds application state and simple helpers.
*/
export function createState(){
  const items = [];
  const capture = new Map();
  return {
    items,
    capture,
    timeNowISO(){ return new Date().toISOString(); },
  };
}