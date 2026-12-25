import "server-only";
import { cache } from "react";
import { callAsUser, type Method } from "@/lib/services/client";
import { servicesConfig } from "@/lib/services/config";
import type { Address, AddressInput, Profile } from "./types";

// The User Service, as the signed-in person. Its contract is
// services/user/openapi.json.

export const hasUserService = () => servicesConfig().users !== null;

const call = <T>(method: Method, path: string, body?: object) =>
  callAsUser<T>(method, `${servicesConfig().users}/v1/users/me${path}`, { body });

const one = (id: string) => `/addresses/${encodeURIComponent(id)}`;

export const getProfile = cache(() => call<Profile>("GET", ""));
export const changeProfile = (changes: { displayName: string | null }) =>
  call<Profile>("PATCH", "", changes);
export const getAddresses = () => call<{ items: Address[] }>("GET", "/addresses");
export const getAddress = cache((id: string) => call<Address>("GET", one(id)));
export const addAddress = (address: AddressInput) =>
  call<Address>("POST", "/addresses", address);
export const changeAddress = (id: string, changes: Partial<AddressInput>) =>
  call<Address>("PATCH", one(id), changes);
export const deleteAddress = (id: string) => call<void>("DELETE", one(id));
