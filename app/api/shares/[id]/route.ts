import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { isUuid, SHARE_BUCKET } from "@/lib/recording-shares";

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ error: "Share id is invalid." }, { status: 400 });
    const supabase = await createClient();
    if (!supabase) return NextResponse.json({ error: "Hosted sharing is not configured." }, { status: 503 });
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const { data: share } = await supabase
        .from("recording_shares")
        .select("id,storage_path,owner_id")
        .eq("id", id)
        .eq("owner_id", user.id)
        .single();
    if (!share) return NextResponse.json({ error: "Share not found." }, { status: 404 });

    const { error } = await supabase
        .from("recording_shares")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", id)
        .eq("owner_id", user.id);
    if (error) return NextResponse.json({ error: "Could not revoke share." }, { status: 500 });
    await supabase.storage.from(SHARE_BUCKET).remove([share.storage_path]);
    return NextResponse.json({ revoked: true });
}
