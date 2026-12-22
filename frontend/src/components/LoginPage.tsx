import { FormEvent, useEffect, useState } from "react";
import { LoginRequest, SignupRequest } from "../api/auth";
import { getErrorMessage } from "../api/http";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

interface LoginPageProps {
  isSubmitting: boolean;
  sessionMessage: string | null;
  onLogin: (request: LoginRequest) => Promise<void>;
  onSignup: (request: SignupRequest) => Promise<void>;
}

export default function LoginPage({
  isSubmitting,
  sessionMessage,
  onLogin,
  onSignup,
}: LoginPageProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setFormError(null);
  }, [isSignUp]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormMessage(null);
    setFormError(null);

    try {
      if (isSignUp) {
        await onSignup({
          email,
          password,
          username,
          display_name: displayName,
        });

        setFormMessage("Account created. Sign in with the same credentials.");
        setPassword("");
        setIsSignUp(false);
        return;
      }

      await onLogin({
        email,
        password,
      });
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{
        background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
      }}
    >
      <Card className="w-full max-w-md p-8 shadow-lg border-[#d0e4ff]">
        <div className="text-center mb-8">
          <p className="text-xs uppercase tracking-[0.24em] text-[#4A90E2] mb-3">
            Phase 1 Auth
          </p>
          <h1 className="text-4xl mb-3" style={{ color: "#4A90E2" }}>
            Wear House
          </h1>
          <p className="text-gray-600">
            Sign in with the canonical auth APIs before accessing protected
            sections.
          </p>
        </div>

        {(sessionMessage || formMessage || formError) && (
          <div
            className={`mb-4 rounded-lg border px-4 py-3 text-sm ${
              formError
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-blue-200 bg-blue-50 text-blue-700"
            }`}
          >
            {formError ?? formMessage ?? sessionMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <>
              <div className="space-y-2">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="Enter your username"
                  autoComplete="username"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="display-name">Display Name</Label>
                <Input
                  id="display-name"
                  type="text"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Enter your display name"
                  required
                />
              </div>
            </>
          )}

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="user@example.com"
              autoComplete={isSignUp ? "email" : "username"}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              minLength={8}
              required
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
            style={{
              backgroundColor: "#4A90E2",
              color: "white",
            }}
          >
            {isSubmitting
              ? "Processing..."
              : isSignUp
                ? "Create Account"
                : "Sign In"}
          </Button>
        </form>

        <div className="mt-6 text-center text-sm text-gray-600">
          <button
            type="button"
            onClick={() => setIsSignUp((current) => !current)}
            className="hover:text-gray-900"
          >
            {isSignUp
              ? "Already have an account? Sign in"
              : "Need an account? Create one"}
          </button>
        </div>
      </Card>
    </div>
  );
}
