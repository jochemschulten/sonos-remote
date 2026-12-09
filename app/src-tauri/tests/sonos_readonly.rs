// Opt-in local integration check; intentionally read-only.
#[test]
#[ignore]
fn read_only_sonos_checks() {
    let ip = std::env::var("SONOS_IP").expect("SONOS_IP is required");
    let rt = tokio::runtime::Runtime::new().unwrap();
    rt.block_on(async {
        let d = reqwest::get(format!("http://{ip}:1400/xml/device_description.xml"))
            .await
            .unwrap();
        assert!(d.status().is_success());
        let groups = sonoradio_lib::sonos::topology::groups(&ip).await.unwrap();
        println!("groups: {groups:#?}");
        let volume = sonoradio_lib::sonos::soap::get_group_volume(&ip)
            .await
            .unwrap();
        println!("group volume: {volume}");
        let now_playing = sonoradio_lib::sonos::soap::now_playing(&ip).await.unwrap();
        println!("now playing: {now_playing:#?}");
    });
}
