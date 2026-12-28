/*
  THE MEMBER INVITATIONS — the launch announcement, sent in waves from
  /portal/admin/members/invitations: a branded email inviting each imported member
  to sign in. They have a login already (the import made it); the email
  just tells them the portal is open and how to get in.

  LIVE FOR LAUNCH (December 2026). `INVITES_LIVE` was false before launch:
  the screen showed the email as it will land and the server refused a real
  wave however it was asked. True, Management sends waves (40 a click,
  skipping anyone already invited or signed in); nothing goes out unless
  someone clicks Send. Setting it back to false locks the waves again.

  PURE: the screen and the actions read it.
*/

export const INVITES_LIVE = true;

/** People per wave send: small batches protect the sending domain and the request's time limit. */
export const WAVE_LIMIT = 40;
