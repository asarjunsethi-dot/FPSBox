// Where online play lives. These values are meant to be public: the key only allows what the database rules allow.
// Leave them empty and the game runs as single player, with no online button.
const CONFIG = {
  supabaseUrl: "https://yxtkjagksqyrehvglkwg.supabase.co",
  supabaseKey: "sb_publishable_bB6nJs-3jg5Q6SzSZ_FOmg_q2wYARoM", // the publishable key. Never put a secret or service key here.
  relayUrl: "https://greybox-relay.fpsbox.workers.dev/", // hands out passes for the relay. Empty means players connect directly and can see each other's internet address.
};
