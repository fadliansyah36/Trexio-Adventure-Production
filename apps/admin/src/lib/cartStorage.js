import { apiFetch } from "./api";

// Ephemeral UI cache only. The authenticated backend is the durable cart source.
let cartCache = [];

function emitCartUpdate(items) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cart-updated", { detail: items }));
  }
}

export function getStoredCart() {
  return cartCache;
}

export function setStoredCart(items) {
  cartCache = Array.isArray(items) ? items : [];
  emitCartUpdate(cartCache);
  return cartCache;
}

export async function fetchAndSyncCart() {
  const backendItems = await apiFetch("/cart");
  if (!Array.isArray(backendItems)) {
    throw new Error("Respons keranjang dari server tidak valid.");
  }
  return setStoredCart(backendItems);
}

export async function addItemToCart(payload) {
  await apiFetch("/cart", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const items = await fetchAndSyncCart();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-cart-drawer"));
  }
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
  return setStoredCart([]);
}
