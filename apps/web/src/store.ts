import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { PublicUser } from "./types";

type SessionState = {
  user: PublicUser | null;
  sessionExpired: boolean;
};

const initialState: SessionState = {
  user: null,
  sessionExpired: false,
};

const sessionSlice = createSlice({
  name: "session",
  initialState,
  reducers: {
    setUser(state, action: PayloadAction<PublicUser | null>) {
      state.user = action.payload;
      if (action.payload) state.sessionExpired = false;
    },
    markSessionExpired(state) {
      state.user = null;
      state.sessionExpired = true;
    },
  },
});

export const { setUser, markSessionExpired } = sessionSlice.actions;

export const store = configureStore({
  reducer: {
    session: sessionSlice.reducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
