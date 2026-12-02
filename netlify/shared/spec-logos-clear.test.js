const assert = require("node:assert/strict");
const test = require("node:test");
const firebaseAdmin = require("./firebase-admin");

const deletedPaths = [];
const storedCodes = [
  "902000034.png",
  "902000059.png",
  "902000006.png",
  "902000007.png",
  "902000030.png",
  "902000060.png",
  "902000008.png",
  "archive/902000006.png",
];
const adminMock = {
  firestore() {
    return {
      collection(name) {
        assert.equal(name, "users");
        return {
          doc: () => ({
            get: async () => ({ data: () => ({ role: "ceo" }) }),
          }),
        };
      },
    };
  },
  storage() {
    return {
      getFiles: async ({ prefix }) => [[
        ...storedCodes.map(code => ({
          name: `${prefix}${code}`,
          delete: async () => { deletedPaths.push(`${prefix}${code}`); },
        })),
      ]],
    };
  },
};

firebaseAdmin.getAdmin = () => adminMock;
firebaseAdmin.verifyFirebaseUser = async () => ({ uid: "admin-test" });
const { handler } = require("../functions/spec-logos-clear");

test("clears avatar and letter SPEC logos, but keeps unsupported and nested files", async () => {
  deletedPaths.length = 0;
  const response = await handler({
    httpMethod: "DELETE",
    queryStringParameters: { hour: "20" },
    headers: { authorization: "Bearer test-token" },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { deletedCount: 5 });
  assert.deepEqual(deletedPaths, [
    "teams/modo-liga/logos/spec/20H/902000034.png",
    "teams/modo-liga/logos/spec/20H/902000059.png",
    "teams/modo-liga/logos/spec/20H/902000006.png",
    "teams/modo-liga/logos/spec/20H/902000007.png",
    "teams/modo-liga/logos/spec/20H/902000030.png",
  ]);
});
