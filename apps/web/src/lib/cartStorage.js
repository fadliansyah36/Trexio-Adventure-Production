import { apiFetch } from "./api";

function emitCartUpdate(items) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cart-updated", { detail: items }));
  }
}

// Cart records are owned by the authenticated account and live in the API/database.
// Browser storage is deliberately not used as a cart source of truth.
export function getStoredCart() {
  return [];
}

export function setStoredCart(items) {
  emitCartUpdate(Array.isArray(items) ? items : []);
}

export async function fetchAndSyncCart() {
  const items = await apiFetch("/cart");
  if (!Array.isArray(items)) throw new Error("Respons keranjang dari server tidak valid.");
  emitCartUpdate(items);
  return items;
}

export async function addItemToCart(payload) {
  await apiFetch("/cart", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const items = await fetchAndSyncCart();
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("open-cart-drawer"));
  return items;
}

export async function updateCartItemQuantity(cartId, quantity) {
  const newQty = Math.max(1, Number(quantity) || 1);
  await apiFetch(`/cart/${encodeURIComponent(cartId)}`, {
    method: "PUT",
    body: JSON.stringify({ quantity: newQty }),
  });
  return fetchAndSyncCart();
}

export async function removeCartItem(cartId) {
  await apiFetch(`/cart/${encodeURIComponent(cartId)}`, { method: "DELETE" });
  return fetchAndSyncCart();
}

export async function clearCart() {
  await apiFetch("/cart", { method: "DELETE" });
  emitCartUpdate([]);
}
