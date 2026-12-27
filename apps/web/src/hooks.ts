import { useQuery } from "@tanstack/react-query";
import { apiGet, apiMessage } from "./api/client";
import type { Access, Branch, Business, Membership, PublicUser } from "./types";

export function useMe(enabled: boolean) {
  return useQuery({
    queryKey: ["me"],
    enabled,
    queryFn: () => apiGet<{ user: PublicUser; memberships: Membership[]; customer: boolean }>("/auth/me"),
    retry: false,
  });
}

export function useAccess(enabled: boolean) {
  return useQuery({
    queryKey: ["access"],
    enabled,
    queryFn: () => apiGet<Access>("/access"),
    retry: false,
  });
}

export function useBusiness(enabled: boolean) {
  return useQuery({
    queryKey: ["business"],
    enabled,
    queryFn: () => apiGet<Business>("/businesses/current"),
  });
}

export function useBranches(enabled: boolean) {
  return useQuery({
    queryKey: ["branches"],
    enabled,
    queryFn: () => apiGet<Branch[]>("/branches"),
  });
}

export function queryError(error: unknown) {
  return error ? apiMessage(error) : null;
}
