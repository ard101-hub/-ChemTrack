
"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type Role = "admin" | "member" | "viewer";

type Chemical = {
  id: string;
  preferred_name: string;
  formula: string | null;
  cas_number: string | null;
};

type Container = {
  id: string;
  chemical_id: string;
  quantity: string | null;
  concentration: string | null;
  verification_status: string;
  location_id: string | null;
  chemicals: Chemical | Chemical[] | null;
  locations: {
    building: string | null;
    room: string | null;
    cabinet: string | null;
    shelf: string | null;
    position: string | null;
  } | null;
};

export default function Home() {
  const [sessionReady, setSessionReady] = useState(false);
  const [email, setEmail] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [role, setRole] = useState<Role | null>(null);
  const [rows, setRows] = useState<Container[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [draft, setDraft] = useState<any>(null);
  const [location, setLocation] = useState({
    building: "",
    room: "",
    cabinet: "",
    shelf: "",
    position: ""
  });
  const [quantity, setQuantity] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "viewer">("member");

  const canEdit = role === "admin" || role === "member";

  async function refresh() {
    const { data: auth } = await supabase.auth.getSession();

    if (!auth.session) {
      setSignedIn(false);
      setRole(null);
      setRows([]);
      setSessionReady(true);
      return;
    }

    setSignedIn(true);

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", auth.session.user.id)
      .single();

    if (profileError || !profile) {
      setRole(null);
      setRows([]);
      setStatus("Your account profile could not be loaded. Contact your administrator.");
      setSessionReady(true);
      return;
    }

    setRole(profile.role as Role);

    const { data, error } = await supabase
      .from("containers")
      .select(
        "id,chemical_id,quantity,concentration,verification_status,location_id,chemicals(id,preferred_name,formula,cas_number),locations(building,room,cabinet,shelf,position)"
      )
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) setStatus(error.message);
    else setRows((data || []) as unknown as Container[]);

    setSessionReady(true);
  }

  useEffect(() => {
    refresh();

    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      refresh();
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function signIn() {
    if (!email.includes("@")) return;

    setStatus("Sending sign-in link…");

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin
      }
    });

    setStatus(
      error
        ? error.message
        : "Check your email for a secure sign-in link."
    );
  }

  async function signOut() {
    await supabase.auth.signOut();
    setRole(null);
    setRows([]);
    setSignedIn(false);
    setStatus("Signed out.");
  }

  async function inviteMember() {
    if (role !== "admin" || !inviteEmail.includes("@")) return;

    setBusy(true);
    setStatus("Sending invitation…");

    try {
      const { data: auth } = await supabase.auth.getSession();

      if (!auth.session) throw new Error("Please sign in again.");

      const response = await fetch("/api/invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${auth.session.access_token}`
        },
        body: JSON.stringify({
          email: inviteEmail,
          role: inviteRole
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Invitation failed.");
      }

      setStatus(`Invitation sent to ${inviteEmail}.`);
      setInviteEmail("");
    } catch (e: any) {
      setStatus(e.message || "Could not send invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function scan() {
    if (!photo || !canEdit) return;

    setBusy(true);
    setStatus("Reading the bottle label…");
    setDraft(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(photo);
      });

      const { data: { session } } = await supabase.auth.getSession();

      const response = await fetch("/api/identify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token || ""}`
        },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: photo.type
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Identification failed");
      }

      setDraft(result);
      setStatus(
        "Review every field. AI identification is a suggestion, not confirmation."
      );
    } catch (e: any) {
      setStatus(e.message || "Could not process image.");
    } finally {
      setBusy(false);
    }
  }

  async function saveChemical() {
    if (!draft?.preferred_name || !canEdit) return;

    setBusy(true);
    setStatus("Saving verified record…");

    try {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) throw new Error("Please sign in again.");

      const { data: chem, error: ce } = await supabase
        .from("chemicals")
        .insert({
          preferred_name: draft.preferred_name,
          formula: draft.formula || null,
          cas_number: draft.cas_number || null,
          manufacturer: draft.manufacturer || null,
          created_by: auth.user.id
        })
        .select()
        .single();

      if (ce) throw ce;

      const { data: loc, error: le } = await supabase
        .from("locations")
        .insert({
          ...location,
          created_by: auth.user.id
        })
        .select()
        .single();

      if (le) throw le;

      const { error: coe } = await supabase
        .from("containers")
        .insert({
          chemical_id: chem.id,
          location_id: loc.id,
          quantity: quantity || null,
          concentration: draft.concentration || null,
          verification_status: "human_verified",
          label_text: draft.label_text || null,
          created_by: auth.user.id
        });

      if (coe) throw coe;

      setDraft(null);
      setPhoto(null);
      setQuantity("");
      setLocation({
        building: "",
        room: "",
        cabinet: "",
        shelf: "",
        position: ""
      });

      setStatus("Chemical container saved.");
      await refresh();
    } catch (e: any) {
      setStatus(e.message || "Could not save record.");
    } finally {
      setBusy(false);
    }
  }

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        const c = Array.isArray(r.chemicals)
          ? r.chemicals[0]
          : r.chemicals;

        const l = r.locations;

        const text = [
          c?.preferred_name,
          c?.formula,
          c?.cas_number,
          l?.building,
          l?.room,
          l?.cabinet,
          l?.shelf,
          l?.position
        ]
          .join(" ")
          .toLowerCase();

        return text.includes(query.toLowerCase());
      }),
    [rows, query]
  );

  if (!sessionReady) {
    return <main className="shell">Loading ChemTrack…</main>;
  }

  return (
    <main className="shell">
      <header>
        <div className="brand">
          <div className="logo">⚗</div>
          <div>
            <h1>ChemTrack</h1>
            <div className="sub">
              Shared laboratory chemical inventory
            </div>
          </div>
        </div>

        <div className="row">
          {signedIn ? (
            <>
              <span className="pill">
                {role ? role.toUpperCase() : "Loading role"}
              </span>
              <button
                className="btn secondary"
                onClick={signOut}
              >
                Sign out
              </button>
            </>
          ) : (
            <span className="pill">Secure lab access</span>
          )}
        </div>
      </header>

      <section className="hero">
        <h2>Know what you have. Know where it is.</h2>
        <p>
          Photograph chemical labels, verify the extracted
          information, and make storage locations searchable
          by everyone on your lab team.
        </p>
      </section>

      {!signedIn ? (
        <section
          className="panel"
          style={{ maxWidth: 520, margin: "0 auto" }}
        >
          <h3>Sign in to your lab inventory</h3>

          <label className="field">
            University or lab email
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="you@university.edu"
            />
          </label>

          <button
            className="btn"
            disabled={!email.includes("@")}
            onClick={signIn}
          >
            Email me a sign-in link
          </button>

          <p className="note">
            Access is controlled by your lab administrator.
          </p>

          <div className="status">{status}</div>
        </section>
      ) : !role ? (
        <section className="panel">
          <h3>Account access unavailable</h3>
          <p>
            Your profile or role could not be loaded.
            Please contact your ChemTrack administrator.
          </p>
          <div className="status">{status}</div>
        </section>
      ) : (
        <>
          <section className="stats">
            <div className="stat">
              <strong>{rows.length}</strong>
              <span>Active containers</span>
            </div>

            <div className="stat">
              <strong>
                {new Set(rows.map((r) => r.chemical_id)).size}
              </strong>
              <span>Distinct chemicals</span>
            </div>

            <div className="stat">
              <strong>
                {
                  rows.filter(
                    (r) => r.verification_status !== "human_verified"
                  ).length
                }
              </strong>
              <span>Awaiting verification</span>
            </div>
          </section>

          {role === "admin" && (
            <section className="panel">
              <h3>Administrator: Invite a lab member</h3>
              <p className="note">
                Send an invitation to a new lab member.
                You can assign member or viewer access.
              </p>

              <label className="field">
                Email address
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@university.edu"
                />
              </label>

              <label className="field">
                Account role
                <select
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as "member" | "viewer")
                  }
                >
                  <option value="member">Member — can edit inventory</option>
                  <option value="viewer">Viewer — read-only access</option>
                </select>
              </label>

              <button
                className="btn"
                disabled={busy || !inviteEmail.includes("@")}
                onClick={inviteMember}
              >
                {busy ? "Working…" : "Send invitation"}
              </button>

              <div className="status">{status}</div>
            </section>
          )}

          <div className="grid">
            <section className="panel">
              <h3>Search inventory</h3>

              <input
                className="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Chemical name, formula, CAS, room, cabinet…"
              />

              <div className="list">
                {filtered.length ? (
                  filtered.map((r) => {
                    const c = Array.isArray(r.chemicals)
                      ? r.chemicals[0]
                      : r.chemicals;

                    const l = r.locations;

                    return (
                      <div className="item" key={r.id}>
                        <div>
                          <strong>
                            {c?.preferred_name || "Unnamed chemical"}
                          </strong>

                          <div className="meta">
                            {[
                              c?.formula,
                              c?.cas_number && `CAS ${c.cas_number}`
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>

                          <div className="meta">
                            📍{" "}
                            {[
                              l?.building,
                              l?.room && `Room ${l.room}`,
                              l?.cabinet && `Cabinet ${l.cabinet}`,
                              l?.shelf && `Shelf ${l.shelf}`,
                              l?.position
                            ]
                              .filter(Boolean)
                              .join(" → ") || "Location not recorded"}
                          </div>

                          <div className="meta">
                            {[r.concentration, r.quantity]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </div>

                        <span className="tag">
                          {r.verification_status === "human_verified"
                            ? "Verified"
                            : "Review needed"}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="empty">
                    No matching containers. Try another name or location.
                  </div>
                )}
              </div>
            </section>

            {canEdit && (
              <section className="panel">
                <h3>Scan a chemical label</h3>

                <p className="note">
                  Upload a clear photo of one bottle label.
                  Review the extracted information before saving.
                </p>

                <label className="field">
                  Bottle photograph
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(e) =>
                      setPhoto(e.target.files?.[0] || null)
                    }
                  />
                </label>

                <button
                  className="btn"
                  disabled={!photo || busy}
                  onClick={scan}
                >
                  {busy ? "Working…" : "Identify label"}
                </button>

                {draft && (
                  <div
                    style={{
                      marginTop: 16,
                      borderTop: "1px solid #edf1f2",
                      paddingTop: 12
                    }}
                  >
                    <strong>Review AI extraction</strong>

                    {(
                      [
                        "preferred_name",
                        "formula",
                        "cas_number",
                        "manufacturer",
                        "concentration",
                        "label_text"
                      ] as const
                    ).map((k) => (
                      <label className="field" key={k}>
                        {k.replaceAll("_", " ")}
                        <input
                          value={draft[k] || ""}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              [k]: e.target.value
                            })
                          }
                        />
                      </label>
                    ))}

                    <strong>Storage location</strong>

                    {(
                      [
                        "building",
                        "room",
                        "cabinet",
                        "shelf",
                        "position"
                      ] as const
                    ).map((k) => (
                      <label className="field" key={k}>
                        {k}
                        <input
                          value={location[k]}
                          onChange={(e) =>
                            setLocation({
                              ...location,
                              [k]: e.target.value
                            })
                          }
                          placeholder={
                            k === "building" ? "Chemistry building" : ""
                          }
                        />
                      </label>
                    ))}

                    <label className="field">
                      Quantity / container size
                      <input
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        placeholder="e.g. 500 g"
                      />
                    </label>

                    <button
                      className="btn"
                      disabled={
                        busy ||
                        !draft.preferred_name ||
                        !location.room ||
                        !location.cabinet
                      }
                      onClick={saveChemical}
                    >
                      Verify and save container
                    </button>
                  </div>
                )}

                <div className="status">{status}</div>
              </section>
            )}
          </div>

          {role === "viewer" && (
            <p className="note">
              You have read-only access. Contact your administrator
              if you need permission to add or edit inventory.
            </p>
          )}
        </>
      )}

      <p className="note" style={{ marginTop: 24 }}>
        ChemTrack is an inventory locator, not a chemical safety
        authority. Always verify the original container label and
        consult the current SDS and your institution's procedures
        before handling or storing chemicals.
      </p>
    </main>
  );
}
