export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "USER";
};

export type Context = {
  Variables: {
    user?: AuthUser;
  };
};
